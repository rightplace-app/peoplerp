// Review surface for duplicate candidate pairs.

import { ArrowLeft, Merge, X } from "lucide-react";
import type { Person } from "../types.js";
import type { DupPair } from "../lib/dedup.js";
import { initials, avatarColor } from "../lib/avatar.js";

interface DuplicatesViewProps {
  pairs: DupPair[];
  onBack: () => void;
  onMergeRequest: (pair: DupPair) => void;
  onDismiss: (pair: DupPair) => void;
}

function MiniPerson({ p }: { p: Person }) {
  return (
    <div className="min-w-0 flex-1 space-y-0.5">
      <div className="flex items-center gap-2">
        <span
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-medium text-white"
          style={{ backgroundColor: avatarColor(p.id), fontSize: "10px" }}
        >
          {initials(p)}
        </span>
        <span className="min-w-0 truncate font-medium">{p.name || p.primaryEmail || "Unnamed"}</span>
      </div>
      <div className="truncate opacity-70">
        {p.primaryEmail ?? "—"}
        {p.phone ? ` · ${p.phone}` : ""}
        {p.company ? ` · ${p.company}` : ""}
      </div>
      <div className="opacity-70">
        {p.notes.length} notes · {p.tasks.filter((t) => !t.done).length} open tasks · {p.sources.length} sources
      </div>
    </div>
  );
}

export default function DuplicatesView({ pairs, onBack, onMergeRequest, onDismiss }: DuplicatesViewProps) {
  return (
    <div className="page-people-dups flex h-full min-h-0 flex-col">
      <div
        className="shrink-0 flex items-center gap-2.5 border-b-[0.5px] border-header-border px-4"
        style={{ height: "var(--toolbar-height)" }}
      >
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-foreground/5"
        >
          <ArrowLeft size={14} className="opacity-70" />
        </button>
        <h1 className="font-semibold tracking-tight">Possible duplicates</h1>
        <span className="opacity-70">{pairs.length}</span>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {pairs.length === 0 && (
          <div className="flex h-full items-center justify-center opacity-70">No duplicates left. Nice and clean.</div>
        )}
        {pairs.map((pair) => (
          <div
            key={pair.key}
            className="page-people-dups__card flex items-start gap-3 rounded-lg border border-border/40 p-3"
            data-rp-type="people.dup"
            data-rp-id={pair.key}
            data-rp-label={`${pair.a.name} / ${pair.b.name}`}
          >
            <MiniPerson p={pair.a} />
            <MiniPerson p={pair.b} />
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <span className="rounded bg-primary/10 px-1.5 py-0.5 leading-none text-primary">{pair.reason}</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onMergeRequest(pair)}
                  className="inline-flex items-center gap-1 rounded bg-foreground/[0.06] px-2 py-1 font-medium hover:bg-foreground/10"
                >
                  <Merge size={12} /> Merge…
                </button>
                <button
                  type="button"
                  onClick={() => onDismiss(pair)}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 opacity-70 hover:bg-foreground/5 hover:opacity-100"
                >
                  <X size={12} /> Not a duplicate
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
