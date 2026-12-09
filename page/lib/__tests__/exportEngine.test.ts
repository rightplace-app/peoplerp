import { describe, it, expect } from "vitest";
import { peopleToCsvRows, exportFilename, EXPORT_HEADERS } from "../exportEngine.js";
import { parseCsv, toCsv } from "../csv.js";
import { emptyPerson } from "../../types.js";

describe("peopleToCsvRows", () => {
  it("emits header + canonical columns, joined multi-values, and round-trips", () => {
    const p = {
      ...emptyPerson(),
      id: "1",
      name: "Jane",
      primaryEmail: "j@a.co",
      emails: ["alt@a.co"],
      phone: "1",
      company: "Acme",
      roles: ["client"],
      tags: ["vip", "eu"],
      notes: [{ id: "n", body: "hello", createdAt: 2, updatedAt: 2 }],
      createdAt: 1,
      updatedAt: 2,
    };
    const rows = peopleToCsvRows([p], { "1": ["Retainers"] });
    expect(rows[0]).toEqual([...EXPORT_HEADERS]);
    const parsed = parseCsv(toCsv(rows));
    expect(parsed.rows[0][0]).toBe("Jane");
    expect(parsed.rows[0][5]).toBe("client");
    expect(parsed.rows[0][6]).toBe("vip; eu");
    expect(parsed.rows[0][7]).toBe("Retainers");
  });
});

describe("exportFilename", () => {
  it("stamps the date", () => {
    expect(exportFilename("csv")).toMatch(/^people-\d{4}-\d{2}-\d{2}\.csv$/);
  });
});
