import { describe, it, expect } from "vitest";
import { guessMapping, buildPlan, applyPlan } from "../importEngine.js";
import { emptyPerson } from "../../types.js";

describe("guessMapping", () => {
  it("fuzzy-matches common headers; first email wins, later ones → additionalEmail", () => {
    const m = guessMapping(["Full Name", "E-mail", "Work Email", "Organization", "phone #", "junk"]);
    expect(m).toEqual(["name", "email", "additionalEmail", "company", "phone", "ignore"]);
  });
});

const MAP = ["name", "email", "tags"] as const;

describe("buildPlan", () => {
  const existing = [{ ...emptyPerson(), id: "x", name: "Old", primaryEmail: "old@a.co" }];
  it("classifies new / merge / in-file duplicate / skipped", () => {
    const rows = [
      ["Jane", "jane@a.co", "vip, eu"],
      ["Old Sam", "OLD@A.CO", ""], // merge (case-insensitive)
      ["Jane again", "jane@a.co", "extra"], // dup-in-file → folds into row 1
      ["", "", ""], // skipped
      ["NoEmail", "", ""], // new (no email, no dedup)
    ];
    const plan = buildPlan(rows, [...MAP], existing);
    expect(plan.summary).toEqual({ newCount: 2, mergeCount: 1, dupInFile: 1, skipped: 1 });
    const jane = plan.entries.find((e) => e.values.email === "jane@a.co")!;
    expect(jane.status).toBe("new");
    expect(jane.values.tags).toEqual(["vip", "eu", "extra"]); // folded
  });
});

describe("applyPlan", () => {
  it("creates new people, fill-blank-merges existing, unions collections, appends SourceLink", () => {
    const existing = [{ ...emptyPerson(), id: "x", name: "", primaryEmail: "old@a.co", lockedFields: [] }];
    const plan = buildPlan([["Sam", "old@a.co", "vip"], ["Jane", "jane@a.co", ""]], [...MAP], existing);
    const out = applyPlan(plan, existing, { filename: "c.csv", importId: "imp1", source: "csv" });
    const old = out.find((p) => p.id === "x")!;
    expect(old.name).toBe("Sam"); // blank filled
    expect(old.tags).toEqual(["vip"]); // unioned
    expect(old.sources.some((s) => s.type === "csv")).toBe(true);
    expect(out).toHaveLength(2);
    expect(out.find((p) => p.primaryEmail === "jane@a.co")?.source).toBe("import:csv");
  });
});
