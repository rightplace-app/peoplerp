// Live per-person email history. Read-only composition over the email
// applet's methods (rule #28/#30 — mirrors sources/adapters.ts call
// sites; email_db_query is NOT cross-applet reachable, do not use it).
// Nothing here is persisted; results cache in-memory per session.

import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import type { Person } from "../types.js";
import { callMethod, emailKey } from "../sources/types.js";
import type { EmailEvent } from "./timeline.js";

const PER_QUERY_LIMIT = 50;
const RENDER_CAP = 200;

/**
 * Wrap an address as an FTS5 phrase. A bare `jane@acme.com` is invalid FTS5
 * MATCH syntax (the `@`/`.` aren't token chars and break the parser); a
 * double-quoted phrase tokenizes internally and matches the participant
 * text safely. Inner quotes are doubled per FTS5 escaping.
 */
export function ftsPhrase(addr: string): string {
  return `"${addr.replace(/"/g, '""')}"`;
}

interface SearchRow {
  id?: number;
  message_id?: number;
  thread_id?: number | null;
  threadId?: number | null;
  subject?: string | null;
  snippet?: string | null;
  date?: string | number | null;
  from_address?: string | null;
  fromAddress?: string | null;
  to_addresses?: string | null;
  toAddresses?: string | null;
  cc_addresses?: string | null;
  ccAddresses?: string | null;
}

/** Parse a JSON-array-of-addresses column; tolerate plain strings. */
function addressesIn(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) return arr.map((a) => emailKey(String(a)) ?? "").filter(Boolean);
  } catch {
    /* fall through to substring scan */
  }
  return raw
    .toLowerCase()
    .split(/[,;\s"'[\]]+/)
    .map((a) => emailKey(a) ?? "")
    .filter(Boolean);
}

/** Precision filter (decision P1-A): person must be in from/to/cc. */
export function matchDirection(
  row: Pick<
    SearchRow,
    "from_address" | "fromAddress" | "to_addresses" | "toAddresses" | "cc_addresses" | "ccAddresses"
  >,
  personAddrs: Set<string>,
): { direction: "sent" | "received"; counterpart: string } | null {
  const from = emailKey(row.from_address ?? row.fromAddress ?? null);
  if (from && personAddrs.has(from)) return { direction: "received", counterpart: from };
  for (const a of [
    ...addressesIn(row.to_addresses ?? row.toAddresses),
    ...addressesIn(row.cc_addresses ?? row.ccAddresses),
  ]) {
    if (personAddrs.has(a)) return { direction: "sent", counterpart: a };
  }
  return null;
}

export function mapSearchRow(row: SearchRow, accountId: number, personAddrs: Set<string>): EmailEvent | null {
  const m = matchDirection(row, personAddrs);
  if (!m) return null;
  const id = row.id ?? row.message_id;
  if (typeof id !== "number") return null;
  const rawDate = row.date;
  const date = typeof rawDate === "number" ? rawDate : rawDate ? Date.parse(rawDate) : NaN;
  if (!Number.isFinite(date)) return null;
  return {
    messageId: id,
    threadId: row.thread_id ?? row.threadId ?? null,
    accountId,
    direction: m.direction,
    subject: row.subject ?? "(no subject)",
    snippet: row.snippet ?? "",
    date,
    counterpartAddress: m.counterpart,
  };
}

/**
 * Mark each received email `replied` when a later SENT message exists in the
 * same thread. Mutates in place. Threadless messages are left undefined.
 */
export function deriveReplied(events: EmailEvent[]): void {
  const latestSentByThread = new Map<number, number>();
  for (const e of events) {
    if (e.direction === "sent" && e.threadId != null) {
      const cur = latestSentByThread.get(e.threadId);
      if (cur == null || e.date > cur) latestSentByThread.set(e.threadId, e.date);
    }
  }
  for (const e of events) {
    if (e.direction === "received" && e.threadId != null) {
      const lastSent = latestSentByThread.get(e.threadId);
      e.replied = lastSent != null && lastSent > e.date;
    }
  }
}

export function dedupeEvents(events: EmailEvent[]): EmailEvent[] {
  const seen = new Set<string>();
  return events.filter((e) => {
    const k = `${e.accountId}:${e.messageId}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export interface EmailFetchResult {
  events: EmailEvent[];
  errors: string[];
  capped: boolean;
}

// ── Session caches ────────────────────────────────────────────────────
let accountsCache: { id: number; email: string }[] | null = null;
const personCache = new Map<string, EmailFetchResult>();

export function invalidateEmailCache(personId?: string): void {
  if (personId) {
    personCache.delete(personId);
  } else {
    personCache.clear();
    accountsCache = null;
  }
}

export async function fetchEmailEvents(ctx: AppletCtx, person: Person): Promise<EmailFetchResult> {
  const cached = personCache.get(person.id);
  if (cached) return cached;

  const addrs = new Set(
    [person.primaryEmail, ...person.emails].map((a) => emailKey(a) ?? "").filter(Boolean),
  );
  if (addrs.size === 0) return { events: [], errors: [], capped: false };

  const errors: string[] = [];
  if (!accountsCache) {
    try {
      accountsCache = await callMethod<{ id: number; email: string }[]>(
        ctx,
        "@rightplace/email.listAccounts",
        {},
      );
    } catch (e) {
      // Email applet absent or no accounts — quiet degradation.
      return { events: [], errors: [String(e)], capped: false };
    }
  }

  const queries: Promise<EmailEvent[]>[] = [];
  for (const acct of accountsCache ?? []) {
    for (const addr of addrs) {
      queries.push(
        callMethod<SearchRow[]>(ctx, "@rightplace/email.search", {
          accountId: acct.id,
          query: ftsPhrase(addr),
          limit: PER_QUERY_LIMIT,
        }).then(
          (rows) =>
            (rows ?? []).map((r) => mapSearchRow(r, acct.id, addrs)).filter((e): e is EmailEvent => !!e),
          (e) => {
            errors.push(`${acct.email}: ${String(e)}`);
            return [];
          },
        ),
      );
    }
  }
  const settled = await Promise.all(queries);
  const merged = dedupeEvents(settled.flat()).sort((a, b) => b.date - a.date);
  deriveReplied(merged);
  const capped = merged.length > RENDER_CAP;
  const result = { events: merged.slice(0, RENDER_CAP), errors, capped };
  personCache.set(person.id, result);
  return result;
}
