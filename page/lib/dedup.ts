// Conservative duplicate detection (decision P3-B): strong signals only —
// shared email · same phone + name-token/company · exact name + company.
// Never fuzzy string distance. Plus the pure merge combinator.

import type { Person } from "../types.js";
import { emailKey } from "../sources/types.js";

export const pairKey = (a: string, b: string) => [a, b].sort().join("|");

const normName = (n: string) => n.trim().toLowerCase().replace(/\s+/g, " ");
const normPhone = (p: string | null) => {
  const digits = (p ?? "").replace(/\D/g, "");
  return digits.length >= 7 ? digits.slice(-10) : "";
};
const allEmails = (p: Person) => [p.primaryEmail, ...p.emails].map((e) => emailKey(e) ?? "").filter(Boolean);

export interface DupPair {
  a: Person;
  b: Person;
  reason: string;
  key: string;
}

export function findDuplicatePairs(people: Person[], dismissed: Set<string>): DupPair[] {
  const pairs = new Map<string, DupPair>();
  const add = (a: Person, b: Person, reason: string) => {
    const key = pairKey(a.id, b.id);
    if (!dismissed.has(key) && !pairs.has(key)) pairs.set(key, { a, b, reason, key });
  };
  const bucket = (index: Map<string, Person[]>, k: string, p: Person) => {
    if (!k) return;
    const arr = index.get(k);
    if (arr) arr.push(p);
    else index.set(k, [p]);
  };

  const byEmail = new Map<string, Person[]>();
  const byPhone = new Map<string, Person[]>();
  const byName = new Map<string, Person[]>();
  for (const p of people) {
    for (const e of allEmails(p)) bucket(byEmail, e, p);
    bucket(byPhone, normPhone(p.phone), p);
    bucket(byName, normName(p.name), p);
  }

  for (const arr of byEmail.values())
    for (let i = 0; i < arr.length; i++)
      for (let j = i + 1; j < arr.length; j++) if (arr[i].id !== arr[j].id) add(arr[i], arr[j], "Shared email");

  for (const arr of byPhone.values())
    for (let i = 0; i < arr.length; i++)
      for (let j = i + 1; j < arr.length; j++) {
        const a = arr[i];
        const b = arr[j];
        if (a.id === b.id) continue;
        const tokA = normName(a.name).split(" ")[0];
        const tokB = normName(b.name).split(" ")[0];
        const sameCo = !!a.company && normName(a.company) === normName(b.company ?? "");
        if ((tokA && tokA === tokB) || sameCo) add(a, b, "Same phone");
      }

  for (const arr of byName.values())
    for (let i = 0; i < arr.length; i++)
      for (let j = i + 1; j < arr.length; j++) {
        const a = arr[i];
        const b = arr[j];
        if (a.id === b.id || !a.name.trim()) continue;
        if (a.company && b.company && normName(a.company) === normName(b.company)) add(a, b, "Same name & company");
      }

  return [...pairs.values()];
}

/** Which side wins each scalar. Collections always union. */
export interface MergePicks {
  name: "a" | "b";
  primaryEmail: "a" | "b";
  phone: "a" | "b";
  company: "a" | "b";
}

export function mergePeople(a: Person, b: Person, picks: MergePicks): Person {
  const pick = <K extends keyof Person>(field: K, side: "a" | "b"): Person[K] =>
    (side === "a" ? a : b)[field] ?? (side === "a" ? b : a)[field];
  const primary = pick("primaryEmail", picks.primaryEmail) as string | null;
  const emails = [...new Set([...allEmails(a), ...allEmails(b)].filter((e) => e !== emailKey(primary)))];
  const uniqBy = <T>(arr: T[], k: (t: T) => string) => {
    const seen = new Set<string>();
    return arr.filter((x) => {
      const kk = k(x);
      if (seen.has(kk)) return false;
      seen.add(kk);
      return true;
    });
  };
  return {
    ...a, // winner scaffold: id/createdAt/source of A (caller passes winner as `a`)
    name: pick("name", picks.name) as string,
    primaryEmail: primary,
    emails,
    phone: pick("phone", picks.phone) as string | null,
    company: pick("company", picks.company) as string | null,
    roles: [...new Set([...a.roles, ...b.roles])],
    tags: [...new Set([...a.tags, ...b.tags])],
    notes: uniqBy([...a.notes, ...b.notes], (n) => n.id).sort((x, y) => y.createdAt - x.createdAt),
    tasks: uniqBy([...a.tasks, ...b.tasks], (t) => t.id),
    nextStep: a.nextStep ?? b.nextStep,
    sources: uniqBy([...a.sources, ...b.sources], (s) => s.key),
    lockedFields: [...new Set([...a.lockedFields, ...b.lockedFields])],
    updatedAt: Date.now(),
  };
}
