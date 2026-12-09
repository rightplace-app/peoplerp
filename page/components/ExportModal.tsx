// Export people to CSV or vCard. A small modal (not stepped): pick scope +
// format, see a one-line preview, download. The exported CSV columns
// round-trip through the import mapper.

import { useState, useMemo } from "react";
import { Download } from "lucide-react";
import {
  Modal,
  Button,
  Label,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SegmentedToggle,
} from "@rightplace/ui";
import type { Person } from "../types.js";
import { exportCsv, exportVcf, EXPORT_HEADERS } from "../lib/exportEngine.js";

type Scope = "all" | "view" | "selected";
type Format = "csv" | "vcf";

interface ExportModalProps {
  allPeople: Person[];
  viewPeople: Person[];
  selectedPeople: Person[];
  /** Name of the current list view, or null for All People / filters. */
  viewLabel: string | null;
  listNamesById: Record<string, string[]>;
  onClose: () => void;
  onExported: (count: number, format: Format) => void;
}

export default function ExportModal({
  allPeople,
  viewPeople,
  selectedPeople,
  viewLabel,
  listNamesById,
  onClose,
  onExported,
}: ExportModalProps) {
  const hasSelection = selectedPeople.length > 0;
  const [scope, setScope] = useState<Scope>(hasSelection ? "selected" : "all");
  const [format, setFormat] = useState<Format>("csv");

  const people = useMemo(() => {
    if (scope === "selected") return selectedPeople;
    if (scope === "view") return viewPeople;
    return allPeople;
  }, [scope, allPeople, viewPeople, selectedPeople]);

  const viewOptionLabel = viewLabel ? `"${viewLabel}"` : "Current view";

  const doExport = () => {
    if (format === "csv") exportCsv(people, listNamesById);
    else exportVcf(people);
    onExported(people.length, format);
    onClose();
  };

  return (
    <Modal open onClose={onClose} maxWidth={420}>
      <div className="comp-people-export">
        <Modal.Header>Export people</Modal.Header>
        <Modal.Body className="space-y-4">
          <div className="space-y-1.5">
            <Label>Who</Label>
            <Select value={scope} onValueChange={(v) => setScope(v as Scope)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All people ({allPeople.length})</SelectItem>
                <SelectItem value="view">
                  {viewOptionLabel} ({viewPeople.length})
                </SelectItem>
                {hasSelection && <SelectItem value="selected">Selected ({selectedPeople.length})</SelectItem>}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Format</Label>
            <SegmentedToggle<Format>
              value={format}
              onChange={setFormat}
              full
              options={[
                { value: "csv", label: "CSV" },
                { value: "vcf", label: "vCard" },
              ]}
            />
          </div>

          <p className="comp-people-export__preview rounded-md bg-foreground/[0.03] px-3 py-2 opacity-90">
            Exporting <strong>{people.length}</strong> {people.length === 1 ? "person" : "people"}
            {format === "csv" ? ` · ${EXPORT_HEADERS.length} columns` : " · vCard 3.0"}
          </p>
        </Modal.Body>
        <Modal.Footer className="justify-end">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={doExport} disabled={people.length === 0}>
            <Download size={14} />
            Export
          </Button>
        </Modal.Footer>
      </div>
    </Modal>
  );
}
