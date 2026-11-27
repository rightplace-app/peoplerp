// Pure timeline model: merge persisted notes + source links + live email
// events into one sorted, pinned-aware structure. No I/O, no React.

import type { Person, NoteEntry, SourceLink } from "../types.js";

export interface EmailEvent {
  messageId: number;
  threadId: number | null;
  accountId: number;
  direction: "sent" | "received";
  subject: string;
  snippet: string;
  date: number; // epoch ms
  counterpartAddress: string;
  /** For received mail: a later SENT message exists in the same thread. */
  replied?: boolean;
}

export type TimelineEvent =
  | { kind: "note"; at: number; note: NoteEntry }
  | { kind: "email"; at: number; email: EmailEvent }
  | { kind: "source"; at: number; link: SourceLink };

export interface Timeline {
  /** Pinned notes, newest first — rendered above the day groups. */
  pinned: TimelineEvent[];
  /** Everything else, newest first. */
  events: TimelineEvent[];
}

export function buildTimeline(person: Person, emails: EmailEvent[]): Timeline {
  const all: TimelineEvent[] = [
    ...person.notes.map((note): TimelineEvent => ({ kind: "note", at: note.createdAt, note })),
    ...person.sources.map((link): TimelineEvent => ({ kind: "source", at: link.syncedAt, link })),
    ...emails.map((email): TimelineEvent => ({ kind: "email", at: email.date, email })),
  ].sort((a, b) => b.at - a.at);
  const pinned = all.filter((e) => e.kind === "note" && e.note.pinned);
  const events = all.filter((e) => !(e.kind === "note" && e.note.pinned));
  return { pinned, events };
}

/** "Today" / "Yesterday" / "Jun 28" (local). `now` injectable for tests. */
export function dayLabel(at: number, now: number = Date.now()): string {
  const d = new Date(at);
  const n = new Date(now);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOf(n) - startOf(d)) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return d.toLocaleDateString(
    undefined,
    d.getFullYear() === n.getFullYear()
      ? { month: "short", day: "numeric" }
      : { month: "short", day: "numeric", year: "numeric" },
  );
}
