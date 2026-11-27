// Dependency-free RFC-4180 CSV parse/serialize. Sniffs , ; \t delimiters
// from the header line. Ragged rows are reported, not fatal.

export interface CsvParseResult {
  headers: string[];
  rows: string[][];
  errors: { line: number; msg: string }[];
  delimiter: string;
}

function sniffDelimiter(headerLine: string): string {
  const counts = [",", ";", "\t"].map((d) => ({ d, n: headerLine.split(d).length - 1 }));
  counts.sort((a, b) => b.n - a.n);
  return counts[0].n > 0 ? counts[0].d : ",";
}

export function parseCsv(text: string): CsvParseResult {
  const src = text.replace(/^﻿/, "");
  const firstNl = src.indexOf("\n");
  const delimiter = sniffDelimiter(firstNl === -1 ? src : src.slice(0, firstNl));

  const records: { fields: string[]; startLine: number }[] = [];
  let field = "";
  let fields: string[] = [];
  let inQuotes = false;
  let line = 1;
  let recordStartLine = 1;
  let atRecordStart = true;

  const pushField = () => {
    fields.push(field);
    field = "";
  };
  const pushRecord = () => {
    pushField();
    // A single empty field means a blank physical line — skip it.
    if (fields.length === 1 && fields[0] === "") {
      fields = [];
      return;
    }
    records.push({ fields, startLine: recordStartLine });
    fields = [];
  };

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (atRecordStart) {
      recordStartLine = line;
      atRecordStart = false;
    }
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (c === "\n") line++;
        field += c;
      }
    } else if (c === '"' && field === "") {
      inQuotes = true;
    } else if (c === delimiter) {
      pushField();
    } else if (c === "\r") {
      // swallow — the following \n ends the record
    } else if (c === "\n") {
      pushRecord();
      line++;
      atRecordStart = true;
    } else {
      field += c;
    }
  }
  // Trailing record with no final newline.
  if (field !== "" || fields.length > 0) pushRecord();

  if (records.length === 0) {
    return { headers: [], rows: [], errors: [{ line: 1, msg: "Empty file" }], delimiter };
  }

  const headers = records[0].fields.map((h) => h.trim());
  const rows: string[][] = [];
  const errors: { line: number; msg: string }[] = [];
  for (let r = 1; r < records.length; r++) {
    const rec = records[r];
    if (rec.fields.length !== headers.length) {
      errors.push({ line: rec.startLine, msg: `Expected ${headers.length} fields, got ${rec.fields.length}` });
      continue;
    }
    rows.push(rec.fields);
  }
  return { headers, rows, errors, delimiter };
}

export function toCsv(rows: string[][]): string {
  const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(esc).join(",")).join("\n");
}
