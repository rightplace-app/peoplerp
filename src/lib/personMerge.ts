// Shared, adapter-free merge helpers used by BOTH the sync engine and the
// import engine (rule #28 — single source of truth, no forking). Kept in
// its own module so importing them doesn't pull in the source adapters
// (which reach host-only shims and can't load in unit tests).

import type { Person } from "../types.js";
import { emailKey, type NormalizedRecord } from "../sources/types.js";

/** Index existing people by every normalized email → first owner. */
export function indexByEmail(people: Person[]): Map<string, Person> {
  const idx = new Map<string, Person>();
  for (const p of people) {
    const keys = [p.primaryEmail, ...p.emails];
    for (const k of keys) {
      const e = emailKey(k);
      if (e && !idx.has(e)) idx.set(e, p);
    }
  }
  return idx;
}

/** Fill only empty, unlocked canonical fields from a normalized record. */
export function fillBlanks(person: Person, rec: NormalizedRecord): boolean {
  let changed = false;
  if (rec.name && !person.name && !person.lockedFields.includes("name")) {
    person.name = rec.name;
    changed = true;
  }
  if (rec.phone && !person.phone && !person.lockedFields.includes("phone")) {
    person.phone = rec.phone;
    changed = true;
  }
  if (rec.company && !person.company && !person.lockedFields.includes("company")) {
    person.company = rec.company;
    changed = true;
  }
  return changed;
}
