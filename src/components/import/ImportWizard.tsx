// 3-step import wizard: File → Map → Review. CSV maps columns; vCard
// auto-maps. Previews are selective (sample values while mapping; a
// truncated row preview at review — not every row). Storage decision
// P3-STORAGE: warn ≥5,000 rows, refuse ≥20,000.

import { useState, useRef, useMemo } from "react";
import { Upload, ChevronRight, ChevronLeft, Check, Loader2 } from "lucide-react";
import {
  Modal,
  Button,
  Label,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@rightplace/ui";
import type { Person, PeopleList } from "../../types.js";
import { parseCsv } from "../../lib/csv.js";
import { parseVcf } from "../../lib/vcard.js";
import { guessMapping, buildPlan, PERSON_FIELDS, type PersonField, type ImportPlan } from "../../lib/importEngine.js";

const WARN_ROWS = 5000;
const MAX_ROWS = 20000;
const MAX_BYTES = 20 * 1024 * 1024;
const PREVIEW_ROWS = 50;

const FIELD_LABELS: Record<PersonField, string> = {
  name: "Name",
  email: "Email",
  additionalEmail: "Additional email",
  phone: "Phone",
  company: "Company",
  roles: "Roles",
  tags: "Tags",
  notes: "Notes",
  ignore: "(ignore)",
};

interface ImportWizardProps {
  people: Person[];
  lists: PeopleList[];
  onClose: () => void;
  onImport: (
    plan: ImportPlan,
    meta: { filename: string; source: "csv" | "vcard" },
    addToListId: string | null,
    newListName: string | null,
  ) => Promise<void>;
}

type Step = 1 | 2 | 3;

export default function ImportWizard({ people, lists, onClose, onImport }: ImportWizardProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>(1);
  const [filename, setFilename] = useState("");
  const [source, setSource] = useState<"csv" | "vcard">("csv");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [parseErrors, setParseErrors] = useState<{ line: number; msg: string }[]>([]);
  const [mapping, setMapping] = useState<PersonField[]>([]);
  const [listChoice, setListChoice] = useState<string>("__none__");
  const [newListName, setNewListName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);

  const handleFile = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    if (f.size > MAX_BYTES) {
      setError("File is larger than 20 MB.");
      return;
    }
    const text = await f.text();
    setFilename(f.name);
    const isVcf = /\.vcf$/i.test(f.name) || /^BEGIN:VCARD/im.test(text.slice(0, 200));
    if (isVcf) {
      const cards = parseVcf(text);
      if (cards.length === 0) {
        setError("No contacts found in this vCard file.");
        return;
      }
      if (cards.length >= MAX_ROWS) {
        setError(`This file has ${cards.length} contacts — People imports up to ${MAX_ROWS.toLocaleString()}.`);
        return;
      }
      setSource("vcard");
      setHeaders(["Name", "Email", "Additional emails", "Phone", "Company", "Notes"]);
      setMapping(["name", "email", "additionalEmail", "phone", "company", "notes"]);
      setRows(cards.map((c) => [c.name, c.emails[0] ?? "", c.emails.slice(1).join(", "), c.phone ?? "", c.company ?? "", c.note ?? ""]));
      setParseErrors([]);
      setStep(3);
      return;
    }
    const r = parseCsv(text);
    if (r.rows.length === 0) {
      setError("No data rows found.");
      return;
    }
    if (r.rows.length >= MAX_ROWS) {
      setError(`This file has ${r.rows.length.toLocaleString()} rows — People imports up to ${MAX_ROWS.toLocaleString()}.`);
      return;
    }
    setSource("csv");
    setHeaders(r.headers);
    setRows(r.rows);
    setParseErrors(r.errors);
    setMapping(guessMapping(r.headers));
    setStep(2);
  };

  const setMapAt = (i: number, field: PersonField) => {
    setMapping((prev) => {
      const next = [...prev];
      const single = ["name", "email", "phone", "company", "notes"].includes(field);
      if (single) for (let j = 0; j < next.length; j++) if (j !== i && next[j] === field) next[j] = "ignore";
      next[i] = field;
      return next;
    });
  };

  const hasEmail = mapping.includes("email");
  const plan = useMemo(() => (step === 3 ? buildPlan(rows, mapping, people) : null), [step, rows, mapping, people]);
  const preview = useMemo(() => plan?.entries.slice(0, PREVIEW_ROWS) ?? [], [plan]);

  const doImport = async () => {
    if (!plan) return;
    setBusy(true);
    setError(null);
    try {
      await onImport(
        plan,
        { filename, source },
        listChoice === "__none__" || listChoice === "__new__" ? null : listChoice,
        listChoice === "__new__" ? newListName.trim() || filename.replace(/\.\w+$/, "") : null,
      );
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={busy ? () => {} : onClose} maxWidth={720}>
      <div className="comp-people-import">
        <Modal.Header>
          Import people
          <span className="ml-2 opacity-70">
            {(["File", "Map", "Review"] as const).map((s, i) => (
              <span key={s} className={i + 1 === step ? "text-primary" : ""}>
                {i > 0 && " · "}
                {i + 1} {s}
              </span>
            ))}
          </span>
        </Modal.Header>
        <Modal.Body>
          {step === 1 && (
            <div
              className={`comp-people-import__drop flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-6 ${
                drag ? "border-primary bg-primary/5" : "border-border"
              }`}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                void handleFile(e.dataTransfer.files[0]);
              }}
            >
              <Upload size={20} className="opacity-70" />
              <p className="opacity-70">Drop a CSV or vCard file here</p>
              <Button variant="outline" onClick={() => fileRef.current?.click()}>
                Choose file
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.vcf,text/csv,text/vcard"
                className="hidden"
                onChange={(e) => void handleFile(e.target.files?.[0])}
              />
              <p className="opacity-70">.csv · .vcf</p>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              {rows.length >= WARN_ROWS && (
                <p className="rounded-md bg-primary/5 px-3 py-2">
                  {rows.length.toLocaleString()} rows — People is tuned for up to a few thousand contacts; large imports may feel slow.
                </p>
              )}
              {parseErrors.length > 0 && (
                <p className="rounded-md bg-destructive/10 px-3 py-2 text-destructive">
                  {parseErrors.length} row{parseErrors.length === 1 ? "" : "s"} couldn't be parsed and will be skipped (first:
                  line {parseErrors[0].line} — {parseErrors[0].msg}).
                </p>
              )}
              <div className="comp-people-import__map max-h-[320px] space-y-1.5 overflow-y-auto pr-1">
                {headers.map((h, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{h}</div>
                      <div className="truncate opacity-70">{rows.find((r) => (r[i] ?? "").trim())?.[i] ?? "(empty)"}</div>
                    </div>
                    <ChevronRight size={13} className="shrink-0 opacity-70" />
                    <Select value={mapping[i]} onValueChange={(v) => setMapAt(i, v as PersonField)}>
                      <SelectTrigger className="w-[170px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PERSON_FIELDS.map((f) => (
                          <SelectItem key={f} value={f}>
                            {FIELD_LABELS[f]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
              {!hasEmail && (
                <p className="rounded-md bg-primary/5 px-3 py-2">
                  No column maps to Email — every row imports as a new person and can't be deduplicated.
                </p>
              )}
            </div>
          )}

          {step === 3 && plan && (
            <div className="space-y-3">
              <p>
                <strong>{plan.entries.length}</strong> to import · {plan.summary.newCount} new ·{" "}
                {plan.summary.mergeCount} merge into existing
                {plan.summary.dupInFile > 0 && <> · {plan.summary.dupInFile} folded in-file duplicates</>}
                {plan.summary.skipped > 0 && <> · {plan.summary.skipped} empty skipped</>}
              </p>
              <div className="comp-people-import__preview max-h-[280px] overflow-y-auto rounded-md border border-border/40">
                <table className="w-full">
                  <thead className="sticky top-0 bg-background">
                    <tr className="border-b border-border/40 text-left opacity-70">
                      <th className="px-2 py-1.5 font-medium">Status</th>
                      <th className="px-2 py-1.5 font-medium">Name</th>
                      <th className="px-2 py-1.5 font-medium">Email</th>
                      <th className="px-2 py-1.5 font-medium">Company</th>
                      <th className="px-2 py-1.5 font-medium">Tags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((e, i) => (
                      <tr key={i} className="border-b border-border/20">
                        <td className="px-2 py-1">
                          {e.status === "merge" ? (
                            <span className="rounded bg-primary/10 px-1.5 py-0.5 leading-none text-primary">
                              Merge → {e.targetName}
                            </span>
                          ) : (
                            <span className="rounded bg-foreground/10 px-1.5 py-0.5 leading-none">New</span>
                          )}
                        </td>
                        <td className="max-w-[130px] truncate px-2 py-1">{e.values.name || "—"}</td>
                        <td className="max-w-[160px] truncate px-2 py-1">{e.values.email ?? "—"}</td>
                        <td className="max-w-[110px] truncate px-2 py-1">{e.values.company ?? "—"}</td>
                        <td className="max-w-[120px] truncate px-2 py-1">{e.values.tags.join(", ") || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {plan.entries.length > PREVIEW_ROWS && (
                <p className="opacity-70">
                  Showing first {PREVIEW_ROWS} of {plan.entries.length}.
                </p>
              )}
              <div className="flex items-center gap-2">
                <Label className="mb-0 shrink-0">Add all to list</Label>
                <Select value={listChoice} onValueChange={setListChoice}>
                  <SelectTrigger className="w-[200px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Don't add to a list</SelectItem>
                    {lists.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.name}
                      </SelectItem>
                    ))}
                    <SelectItem value="__new__">＋ New list…</SelectItem>
                  </SelectContent>
                </Select>
                {listChoice === "__new__" && (
                  <input
                    value={newListName}
                    onChange={(e) => setNewListName(e.target.value)}
                    placeholder={filename.replace(/\.\w+$/, "")}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    className="h-8 flex-1 rounded-md border border-border/60 bg-background px-2"
                  />
                )}
              </div>
            </div>
          )}

          {error && <p className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-destructive">{error}</p>}
        </Modal.Body>
        <Modal.Footer className="justify-between">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <div className="flex gap-2">
            {step > 1 && source === "csv" && (
              <Button variant="outline" disabled={busy} onClick={() => setStep((s) => (s - 1) as Step)}>
                <ChevronLeft size={14} /> Back
              </Button>
            )}
            {step === 2 && (
              <Button onClick={() => setStep(3)}>
                Next <ChevronRight size={14} />
              </Button>
            )}
            {step === 3 && (
              <Button onClick={() => void doImport()} disabled={busy || !plan || plan.entries.length === 0}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                Import {plan?.entries.length ?? 0}
              </Button>
            )}
          </div>
        </Modal.Footer>
      </div>
    </Modal>
  );
}
