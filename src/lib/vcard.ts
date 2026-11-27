// Minimal vCard 3.0: FN, ORG, EMAIL (multi), TEL, NOTE. Unfolds
// continuation lines per RFC 6350 (a CRLF + one leading WSP is removed);
// ignores every other property.

import type { Person } from "../types.js";

export interface VcfCard {
  name: string;
  emails: string[];
  phone: string | null;
  company: string | null;
  note: string | null;
}

function unescapeV(v: string): string {
  return v.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
}
function escapeV(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
}

export function parseVcf(text: string): VcfCard[] {
  // Unfold: a line break followed by a single space/tab continues the
  // previous line — remove the break AND that one whitespace char.
  const unfolded = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const cards: VcfCard[] = [];
  let cur: VcfCard | null = null;
  for (const raw of unfolded) {
    const line = raw.trim();
    if (!line) continue;
    if (/^BEGIN:VCARD$/i.test(line)) {
      cur = { name: "", emails: [], phone: null, company: null, note: null };
      continue;
    }
    if (/^END:VCARD$/i.test(line)) {
      if (cur) cards.push(cur);
      cur = null;
      continue;
    }
    if (!cur) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const prop = line.slice(0, colon).split(";")[0].toUpperCase();
    const value = unescapeV(line.slice(colon + 1).trim());
    if (prop === "FN" && !cur.name) cur.name = value;
    else if (prop === "EMAIL" && value) cur.emails.push(value);
    else if (prop === "TEL" && !cur.phone) cur.phone = value;
    else if (prop === "ORG" && !cur.company) cur.company = value.split(";")[0];
    else if (prop === "NOTE" && !cur.note) cur.note = value;
  }
  return cards;
}

export function toVcf(people: Person[]): string {
  const lines: string[] = [];
  for (const p of people) {
    lines.push("BEGIN:VCARD", "VERSION:3.0", `FN:${escapeV(p.name || p.primaryEmail || "Unnamed")}`);
    for (const e of [p.primaryEmail, ...p.emails]) if (e) lines.push(`EMAIL:${escapeV(e)}`);
    if (p.phone) lines.push(`TEL:${escapeV(p.phone)}`);
    if (p.company) lines.push(`ORG:${escapeV(p.company)}`);
    const note = p.notes.map((n) => n.body).join("\n");
    if (note) lines.push(`NOTE:${escapeV(note)}`);
    lines.push("END:VCARD");
  }
  return lines.join("\r\n") + "\r\n";
}
