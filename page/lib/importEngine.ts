// Pure import staging: mapped CSV rows (or vCard cards) + existing people
// → an ImportPlan (classified entries) → applyPlan produces the next
// people array. Merge semantics mirror the sync engine exactly: fill
// blanks on unlocked scalars, union collections, append a SourceLink.

import type { Person, SourceLink, NoteEntry } from "../types.js";
import { emptyPerson } from "../types.js";
import { emailKey } from "../sources/types.js";
import { indexByEmail, fillBlanks } from "./personMerge.js";

export const PERSON_FIELDS = [
  "name",
  "email",
  "additionalEmail",
  "phone",
  "company",
  "roles",
  "tags",
  "notes",
  "ignore",
] as const;
export type PersonField = (typeof PERSON_FIELDS)[number];

const GUESSES: [RegExp, PersonField][] = [
  [/e-?mail/i, "email"],
  [/(full\s*)?name/i, "name"],
  [/phone|mobile|tel/i, "phone"],
  [/company|org/i, "company"],
  [/role|title/i, "roles"],
  [/tag|label/i, "tags"],
  [/note|comment/i, "notes"],
];

/** One guess per header; single-instance fields degrade (extra email →
 *  additionalEmail, other repeats → ignore). */
export function guessMapping(headers: string[]): PersonField[] {
  const used = new Set<PersonField>();
  return headers.map((h) => {
    const hit = GUESSES.find(([re]) => re.test(h))?.[1] ?? "ignore";
    if (hit === "ignore") return "ignore";
    const multi = hit === "roles" || hit === "tags" || hit === "additionalEmail";
    if (!multi && used.has(hit)) return hit === "email" ? "additionalEmail" : "ignore";
    used.add(hit);
    return hit;
  });
}

export interface ImportValues {
  name: string;
  email: string | null;
  additionalEmails: string[];
  phone: string | null;
  company: string | null;
  roles: string[];
  tags: string[];
  note: string | null;
}

export interface PlanEntry {
  status: "new" | "merge";
  targetId?: string;
  targetName?: string;
  values: ImportValues;
}

export interface ImportPlan {
  entries: PlanEntry[];
  summary: { newCount: number; mergeCount: number; dupInFile: number; skipped: number };
}

const splitMulti = (v: string) =>
  v
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);

function rowToValues(row: string[], mapping: PersonField[]): ImportValues {
  const v: ImportValues = {
    name: "",
    email: null,
    additionalEmails: [],
    phone: null,
    company: null,
    roles: [],
    tags: [],
    note: null,
  };
  mapping.forEach((field, i) => {
    const cell = (row[i] ?? "").trim();
    if (!cell || field === "ignore") return;
    if (field === "name") v.name = v.name || cell;
    else if (field === "email") v.email = emailKey(cell) ?? null;
    else if (field === "additionalEmail")
      v.additionalEmails.push(...splitMulti(cell).map((e) => emailKey(e) ?? "").filter(Boolean));
    else if (field === "phone") v.phone = v.phone ?? cell;
    else if (field === "company") v.company = v.company ?? cell;
    else if (field === "roles") v.roles.push(...splitMulti(cell));
    else if (field === "tags") v.tags.push(...splitMulti(cell));
    else if (field === "notes") v.note = v.note ? `${v.note}\n${cell}` : cell;
  });
  return v;
}

export function buildPlan(rows: string[][], mapping: PersonField[], existing: Person[]): ImportPlan {
  const byEmail = indexByEmail(existing);
  const seenInFile = new Map<string, PlanEntry>();
  const entries: PlanEntry[] = [];
  let dupInFile = 0;
  let skipped = 0;

  for (const row of rows) {
    const values = rowToValues(row, mapping);
    const isEmpty =
      !values.name &&
      !values.email &&
      !values.phone &&
      !values.company &&
      values.additionalEmails.length === 0 &&
      values.roles.length === 0 &&
      values.tags.length === 0 &&
      !values.note;
    if (isEmpty) {
      skipped++;
      continue;
    }

    if (values.email && seenInFile.has(values.email)) {
      const prior = seenInFile.get(values.email)!;
      prior.values.name = prior.values.name || values.name;
      prior.values.phone = prior.values.phone ?? values.phone;
      prior.values.company = prior.values.company ?? values.company;
      prior.values.additionalEmails = [...new Set([...prior.values.additionalEmails, ...values.additionalEmails])];
      prior.values.roles = [...new Set([...prior.values.roles, ...values.roles])];
      prior.values.tags = [...new Set([...prior.values.tags, ...values.tags])];
      prior.values.note =
        prior.values.note && values.note ? `${prior.values.note}\n${values.note}` : prior.values.note ?? values.note;
      dupInFile++;
      continue;
    }

    const target = values.email ? byEmail.get(values.email) : undefined;
    const entry: PlanEntry = target
      ? { status: "merge", targetId: target.id, targetName: target.name || target.primaryEmail || "existing person", values }
      : { status: "new", values };
    entries.push(entry);
    if (values.email) seenInFile.set(values.email, entry);
  }

  return {
    entries,
    summary: {
      newCount: entries.filter((e) => e.status === "new").length,
      mergeCount: entries.filter((e) => e.status === "merge").length,
      dupInFile,
      skipped,
    },
  };
}

export interface ApplyMeta {
  filename: string;
  importId: string;
  source: "csv" | "vcard";
}

function importLink(meta: ApplyMeta, n: number, email: string | null): SourceLink {
  return {
    key: `${meta.source}:${meta.importId}:${n}`,
    type: meta.source,
    resourceLabel: meta.filename,
    resourceId: meta.importId,
    externalId: `row:${n}`,
    email,
    snapshot: {},
    syncedAt: Date.now(),
  };
}

export function applyPlan(plan: ImportPlan, existing: Person[], meta: ApplyMeta): Person[] {
  const now = Date.now();
  const noteEntry = (body: string): NoteEntry => ({
    id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `n_${now}_${Math.round(performance.now())}`,
    body,
    createdAt: now,
    updatedAt: now,
  });
  const out = existing.map((p) => ({
    ...p,
    emails: [...p.emails],
    roles: [...p.roles],
    tags: [...p.tags],
    notes: [...p.notes],
    sources: p.sources.map((s) => ({ ...s })),
    lockedFields: [...p.lockedFields],
    tasks: [...p.tasks],
  }));
  const byId = new Map(out.map((p) => [p.id, p]));

  plan.entries.forEach((e, n) => {
    if (e.status === "merge" && e.targetId) {
      const t = byId.get(e.targetId);
      if (!t) return;
      fillBlanks(t, {
        externalId: "",
        email: e.values.email,
        name: e.values.name || undefined,
        phone: e.values.phone ?? undefined,
        company: e.values.company ?? undefined,
        raw: {},
      });
      t.emails = [...new Set([...t.emails, ...e.values.additionalEmails.filter((a) => a !== emailKey(t.primaryEmail))])];
      t.roles = [...new Set([...t.roles, ...e.values.roles])];
      t.tags = [...new Set([...t.tags, ...e.values.tags])];
      if (e.values.note) t.notes = [noteEntry(e.values.note), ...t.notes];
      t.sources.push(importLink(meta, n, e.values.email));
      t.updatedAt = now;
    } else if (e.status === "new") {
      out.push({
        ...emptyPerson(),
        id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `p_${now}_${n}`,
        name: e.values.name,
        primaryEmail: e.values.email,
        emails: e.values.additionalEmails,
        phone: e.values.phone,
        company: e.values.company,
        roles: e.values.roles,
        tags: e.values.tags,
        notes: e.values.note ? [noteEntry(e.values.note)] : [],
        source: `import:${meta.source}`,
        sources: [importLink(meta, n, e.values.email)],
        createdAt: now,
        updatedAt: now,
      });
    }
  });
  return out;
}
