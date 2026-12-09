// People → CSV rows / file download. Column set is fixed and designed to
// round-trip through the import mapper.

import type { Person } from "../types.js";
import { toCsv } from "./csv.js";
import { toVcf } from "./vcard.js";

export const EXPORT_HEADERS = [
  "Name",
  "Email",
  "Additional emails",
  "Phone",
  "Company",
  "Roles",
  "Tags",
  "Lists",
  "Notes",
  "Created",
  "Updated",
] as const;

export function peopleToCsvRows(people: Person[], listNamesById: Record<string, string[]>): string[][] {
  const rows: string[][] = [[...EXPORT_HEADERS]];
  for (const p of people) {
    rows.push([
      p.name,
      p.primaryEmail ?? "",
      p.emails.join("; "),
      p.phone ?? "",
      p.company ?? "",
      p.roles.join("; "),
      p.tags.join("; "),
      (listNamesById[p.id] ?? []).join("; "),
      [...p.notes].sort((a, b) => b.createdAt - a.createdAt).map((n) => n.body).join(" ⏎ "),
      new Date(p.createdAt).toISOString(),
      new Date(p.updatedAt).toISOString(),
    ]);
  }
  return rows;
}

export function exportFilename(ext: "csv" | "vcf"): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `people-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.${ext}`;
}

/** Browser download (proven pattern — form applet's FormSubmissionsView). */
export function downloadFile(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportCsv(people: Person[], listNamesById: Record<string, string[]>): void {
  downloadFile(toCsv(peopleToCsvRows(people, listNamesById)), exportFilename("csv"), "text/csv");
}
export function exportVcf(people: Person[]): void {
  downloadFile(toVcf(people), exportFilename("vcf"), "text/vcard");
}
