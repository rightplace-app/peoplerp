// Side-by-side merge: radio-pick scalars, auto-union collections.

import { useState } from "react";
import { Loader2, Merge } from "lucide-react";
import { Modal, Button } from "@rightplace/ui";
import type { Person } from "../types.js";
import { mergePeople, type MergePicks } from "../lib/dedup.js";

interface MergeModalProps {
  a: Person;
  b: Person;
  onMerge: (merged: Person, loserId: string) => Promise<void>;
  onClose: () => void;
}

const SCALARS: { field: keyof MergePicks; label: string; get: (p: Person) => string | null }[] = [
  { field: "name", label: "Name", get: (p) => p.name || null },
  { field: "primaryEmail", label: "Primary email", get: (p) => p.primaryEmail },
  { field: "phone", label: "Phone", get: (p) => p.phone },
  { field: "company", label: "Company", get: (p) => p.company },
];

export default function MergeModal({ a, b, onMerge, onClose }: MergeModalProps) {
  const [primary, setPrimary] = useState<"a" | "b">(a.createdAt <= b.createdAt ? "a" : "b");
  const [picks, setPicks] = useState<MergePicks>(() => {
    const winnerFirst: "a" | "b" = a.createdAt <= b.createdAt ? "a" : "b";
    const def = (f: (p: Person) => string | null): "a" | "b" => {
      const w = winnerFirst === "a" ? a : b;
      const l = winnerFirst === "a" ? b : a;
      return f(w) ? winnerFirst : f(l) ? (winnerFirst === "a" ? "b" : "a") : winnerFirst;
    };
    return {
      name: def((p) => p.name || null),
      primaryEmail: def((p) => p.primaryEmail),
      phone: def((p) => p.phone),
      company: def((p) => p.company),
    };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const doMerge = async () => {
    setBusy(true);
    setError(null);
    try {
      const winner = primary === "a" ? a : b;
      const loser = primary === "a" ? b : a;
      const flip = (s: "a" | "b"): "a" | "b" => (primary === "a" ? s : s === "a" ? "b" : "a");
      const merged = mergePeople(winner, loser, {
        name: flip(picks.name),
        primaryEmail: flip(picks.primaryEmail),
        phone: flip(picks.phone),
        company: flip(picks.company),
      });
      await onMerge(merged, loser.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const who = (side: "a" | "b") => (side === "a" ? a : b);
  const label = (p: Person) => p.name || p.primaryEmail || "Unnamed";

  return (
    <Modal open onClose={busy ? () => {} : onClose} maxWidth={560}>
      <div className="comp-person-merge">
        <Modal.Header>Merge two people</Modal.Header>
        <Modal.Body className="space-y-3">
          {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-destructive" role="alert">{error}</p>}
          <div className="flex gap-2">
            {(["a", "b"] as const).map((side) => (
              <label
                key={side}
                className={`flex flex-1 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 ${
                  primary === side ? "border-primary/50 bg-primary/5" : "border-border/40"
                }`}
              >
                <input
                  type="radio"
                  name="merge-primary"
                  checked={primary === side}
                  onChange={() => setPrimary(side)}
                  className="h-3.5 w-3.5 accent-primary"
                />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{label(who(side))}</span>
                  <span className="block truncate opacity-70">Keep as primary record</span>
                </span>
              </label>
            ))}
          </div>

          <div className="comp-person-merge__grid space-y-1">
            <div className="grid grid-cols-[90px_1fr_1fr] gap-2 px-1 font-medium opacity-70">
              <span>Field</span>
              <span className="truncate">{label(a)}</span>
              <span className="truncate">{label(b)}</span>
            </div>
            {SCALARS.map(({ field, label: fl, get }) => (
              <div
                key={field}
                className="grid grid-cols-[90px_1fr_1fr] items-center gap-2 rounded-md bg-foreground/[0.03] px-1 py-1.5"
              >
                <span className="opacity-70">{fl}</span>
                {(["a", "b"] as const).map((side) => {
                  const v = get(who(side));
                  return (
                    <label key={side} className={`flex min-w-0 items-center gap-1.5 ${v ? "cursor-pointer" : "opacity-70"}`}>
                      <input
                        type="radio"
                        name={`pick-${field}`}
                        disabled={!v}
                        checked={picks[field] === side}
                        onChange={() => setPicks((p) => ({ ...p, [field]: side }))}
                        className="h-3 w-3 shrink-0 accent-primary"
                      />
                      <span className="truncate">{v ?? "—"}</span>
                    </label>
                  );
                })}
              </div>
            ))}
            <p className="px-1 opacity-70">
              Emails, tags, roles, lists, notes, follow-ups, and sources are combined automatically. The other primary
              email is kept as an additional email.
            </p>
          </div>
        </Modal.Body>
        <Modal.Footer className="justify-end">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void doMerge()} disabled={busy}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Merge size={14} />} Merge
          </Button>
        </Modal.Footer>
      </div>
    </Modal>
  );
}
