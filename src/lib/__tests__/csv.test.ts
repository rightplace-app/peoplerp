import { describe, it, expect } from "vitest";
import { parseCsv, toCsv } from "../csv.js";

describe("parseCsv", () => {
  it("parses header + rows", () => {
    const r = parseCsv("Name,Email\nJane,jane@a.co\nBob,bob@b.co");
    expect(r.headers).toEqual(["Name", "Email"]);
    expect(r.rows).toEqual([
      ["Jane", "jane@a.co"],
      ["Bob", "bob@b.co"],
    ]);
    expect(r.errors).toEqual([]);
  });
  it("handles quoted commas, escaped quotes, embedded newlines, CRLF", () => {
    const r = parseCsv('Name,Note\r\n"Doe, Jane","She said ""hi""\nand left"\r\n');
    expect(r.rows).toEqual([["Doe, Jane", 'She said "hi"\nand left']]);
  });
  it("strips BOM and sniffs semicolon delimiter", () => {
    const r = parseCsv("﻿Name;Email\nJane;j@a.co");
    expect(r.headers).toEqual(["Name", "Email"]);
    expect(r.rows[0]).toEqual(["Jane", "j@a.co"]);
  });
  it("sniffs tab delimiter", () => {
    expect(parseCsv("Name\tEmail\nJane\tj@a.co").rows[0]).toEqual(["Jane", "j@a.co"]);
  });
  it("flags ragged rows as errors but keeps parsing", () => {
    const r = parseCsv("A,B\n1,2\nonly-one\n3,4");
    expect(r.rows).toEqual([
      ["1", "2"],
      ["3", "4"],
    ]);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].line).toBe(3);
  });
});

describe("toCsv", () => {
  it("quotes fields containing delimiter/quote/newline and round-trips", () => {
    const rows = [
      ["Name", "Note"],
      ["Doe, Jane", 'said "hi"\nbye'],
    ];
    const back = parseCsv(toCsv(rows));
    expect([back.headers, ...back.rows]).toEqual(rows);
  });
});
