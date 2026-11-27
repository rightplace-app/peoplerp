import { describe, it, expect } from "vitest";
import { normalizePerson, emptyPerson, type NoteEntry } from "../../types.js";

describe("normalizePerson tasks + nextStep", () => {
  it("defaults tasks to [] and nextStep to null", () => {
    const p = normalizePerson({ id: "t1" } as never);
    expect(p.tasks).toEqual([]);
    expect(p.nextStep).toBeNull();
  });
  it("keeps valid tasks, drops malformed", () => {
    const good = { id: "a", title: "call", due: null, done: false, doneAt: null, createdAt: 1, updatedAt: 1 };
    const p = normalizePerson({ id: "t2", tasks: [good, { id: "b" }, { title: "no id" }] } as never);
    expect(p.tasks).toEqual([good]);
  });
  it("prunes done tasks older than 30 days, keeps recent done + all open", () => {
    const now = Date.now();
    const old = { id: "o", title: "x", due: null, done: true, doneAt: now - 31 * 86400000, createdAt: 1, updatedAt: 1 };
    const fresh = { id: "f", title: "y", due: null, done: true, doneAt: now - 86400000, createdAt: 1, updatedAt: 1 };
    const open = { id: "p", title: "z", due: null, done: false, doneAt: null, createdAt: 1, updatedAt: 1 };
    const p = normalizePerson({ id: "t3", tasks: [old, fresh, open] } as never);
    expect(p.tasks.map((t) => t.id).sort()).toEqual(["f", "p"]);
  });
});

describe("normalizePerson roles backfill", () => {
  it("keeps an existing roles array", () => {
    const p = normalizePerson({ id: "1", roles: ["client", "vip"] } as never);
    expect(p.roles).toEqual(["client", "vip"]);
  });

  it("backfills legacy single role into roles[]", () => {
    const p = normalizePerson({ id: "2", role: "Designer" } as never);
    expect(p.roles).toEqual(["Designer"]);
  });

  it("yields empty roles when neither is present", () => {
    const p = normalizePerson({ id: "3" } as never);
    expect(p.roles).toEqual([]);
  });

  it("ignores a blank legacy role", () => {
    const p = normalizePerson({ id: "4", role: "   " } as never);
    expect(p.roles).toEqual([]);
  });

  it("emptyPerson has an empty roles array", () => {
    expect(emptyPerson().roles).toEqual([]);
  });
});

describe("normalizePerson notes migration", () => {
  it("wraps a legacy string note as one NoteEntry", () => {
    const p = normalizePerson({ id: "1", notes: "call back tuesday", updatedAt: 1000 } as never);
    expect(p.notes).toHaveLength(1);
    expect(p.notes[0].body).toBe("call back tuesday");
    expect(p.notes[0].createdAt).toBe(1000);
    expect(typeof p.notes[0].id).toBe("string");
  });
  it("keeps a valid NoteEntry[] as-is", () => {
    const n: NoteEntry = { id: "n1", body: "hi", createdAt: 1, updatedAt: 2, pinned: true };
    const p = normalizePerson({ id: "2", notes: [n] } as never);
    expect(p.notes).toEqual([n]);
  });
  it("drops malformed entries and maps null/blank to []", () => {
    expect(normalizePerson({ id: "3", notes: null } as never).notes).toEqual([]);
    expect(normalizePerson({ id: "4", notes: "   " } as never).notes).toEqual([]);
    expect(normalizePerson({ id: "5", notes: [{ id: "x" }, { body: "no id" }] } as never).notes).toEqual([]);
  });
  it("emptyPerson has empty notes array", () => {
    expect(emptyPerson().notes).toEqual([]);
  });
});
