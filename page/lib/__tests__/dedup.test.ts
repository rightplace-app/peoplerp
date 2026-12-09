import { describe, it, expect } from "vitest";
import { findDuplicatePairs, pairKey, mergePeople } from "../dedup.js";
import { emptyPerson } from "../../types.js";

const P = (over: object) => ({ ...emptyPerson(), createdAt: 1, ...over });

describe("findDuplicatePairs — conservative signals only", () => {
  it("shared email", () => {
    const a = P({ id: "a", primaryEmail: "j@a.co" });
    const b = P({ id: "b", emails: ["J@A.CO"] });
    expect(findDuplicatePairs([a, b], new Set()).map((p) => p.reason)).toEqual(["Shared email"]);
  });
  it("same phone + same name first token", () => {
    const a = P({ id: "a", name: "Jane Doe", phone: "+1 (555) 010-0999" });
    const b = P({ id: "b", name: "jane d", phone: "15550100999" });
    expect(findDuplicatePairs([a, b], new Set())).toHaveLength(1);
  });
  it("exact normalized name + same company", () => {
    const a = P({ id: "a", name: "Jane  Doe", company: "Acme" });
    const b = P({ id: "b", name: "jane doe", company: "acme" });
    expect(findDuplicatePairs([a, b], new Set())).toHaveLength(1);
  });
  it("name similarity alone is NOT a signal; dismissed pairs excluded", () => {
    const a = P({ id: "a", name: "Jane Doe" });
    const b = P({ id: "b", name: "Jane Doe" }); // no company/phone/email
    expect(findDuplicatePairs([a, b], new Set())).toHaveLength(0);
    const c = P({ id: "c", primaryEmail: "x@y.z" });
    const d = P({ id: "d", primaryEmail: "x@y.z" });
    expect(findDuplicatePairs([c, d], new Set([pairKey("c", "d")]))).toHaveLength(0);
  });
});

describe("mergePeople", () => {
  it("keeps picked scalars, unions collections, loser primary email joins emails[]", () => {
    const a = P({
      id: "a",
      name: "Jane Doe",
      primaryEmail: "j@a.co",
      tags: ["vip"],
      phone: null,
      notes: [{ id: "n1", body: "x", createdAt: 1, updatedAt: 1 }],
    });
    const b = P({
      id: "b",
      name: "Jane D.",
      primaryEmail: "j@gmail.com",
      tags: ["eu"],
      phone: "555",
      notes: [{ id: "n2", body: "y", createdAt: 2, updatedAt: 2 }],
    });
    const m = mergePeople(a, b, { name: "a", primaryEmail: "a", phone: "b", company: "a" });
    expect(m.id).toBe("a");
    expect(m.name).toBe("Jane Doe");
    expect(m.phone).toBe("555");
    expect(m.primaryEmail).toBe("j@a.co");
    expect(m.emails).toContain("j@gmail.com");
    expect(m.tags.sort()).toEqual(["eu", "vip"]);
    expect(m.notes.map((n) => n.id).sort()).toEqual(["n1", "n2"]);
  });
});
