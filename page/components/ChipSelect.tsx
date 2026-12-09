import { useState, useRef, useEffect, useMemo, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { X, Plus, Check } from "lucide-react";
import { chipStyle, vocabIndex, type VocabItem } from "../lib/vocab.js";
import AddVocabModal from "./AddVocabModal.js";

interface ChipSelectProps {
  kind: "role" | "tag";
  /** Names currently assigned to the person. */
  value: string[];
  /** Predefined items for this kind. */
  vocab: VocabItem[];
  onChange: (next: string[]) => void;
  /** Persist a newly-created predefined item. */
  onCreateVocab: (item: VocabItem) => void;
  /** Table-editor lifecycle (optional). */
  onCommit?: () => void;
  onCancel?: () => void;
  /** Open the dropdown immediately on mount (table editor). */
  autoOpen?: boolean;
  /**
   * Borderless, transparent control that matches a table cell's padding/height
   * so mounting the editor doesn't shift the layout. Used by the table cell
   * editor; the form panel leaves this off for a normal bordered field.
   */
  seamless?: boolean;
}

export default function ChipSelect({
  kind, value, vocab, onChange, onCreateVocab, onCommit, onCancel, autoOpen, seamless,
}: ChipSelectProps) {
  const [open, setOpen] = useState(!!autoOpen);
  const [query, setQuery] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });

  const label = kind === "role" ? "role" : "tag";
  const idx = useMemo(() => vocabIndex(vocab), [vocab]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return vocab.filter((v) => !q || v.name.toLowerCase().includes(q));
  }, [vocab, query]);

  const exactExists = useMemo(() => {
    const q = query.trim().toLowerCase();
    return !!q && vocab.some((v) => v.name.trim().toLowerCase() === q);
  }, [vocab, query]);

  // Position the portal menu under the anchor.
  useLayoutEffect(() => {
    if (open && anchorRef.current) {
      const r = anchorRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + 4, left: r.left, width: r.width });
    }
  }, [open, value.length, query]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      // While the Add-vocab modal is open, ignore outside clicks — clicking in
      // the modal (portaled to body, outside anchor/menu) must not close or
      // commit the cell editor.
      if (addOpen) return;
      const t = e.target as Node;
      if (anchorRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
      onCommit?.();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        onCancel?.();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, addOpen, onCommit, onCancel]);

  const toggle = (name: string) => {
    const has = value.some((v) => v.toLowerCase() === name.toLowerCase());
    onChange(has ? value.filter((v) => v.toLowerCase() !== name.toLowerCase()) : [...value, name]);
  };

  const removeChip = (name: string) =>
    onChange(value.filter((v) => v.toLowerCase() !== name.toLowerCase()));

  const openAdd = () => setAddOpen(true);

  return (
    <div ref={anchorRef} className={seamless ? "comp-chip-select h-full w-full" : "comp-chip-select w-full"}>
      {/* Chip row / trigger */}
      <div
        className={
          seamless
            ? "comp-chip-select__control flex h-full min-h-[32px] w-full items-center gap-1 overflow-hidden bg-transparent px-3 cursor-text"
            : "comp-chip-select__control flex min-h-[28px] w-full flex-wrap items-center gap-1 rounded-md border border-border/60 bg-background px-1.5 py-1 cursor-text"
        }
        onClick={() => setOpen(true)}
      >
        {value.map((name) => {
          const item = idx.get(name.trim().toLowerCase());
          return (
            <span
              key={name}
              className="comp-chip-select__chip inline-flex items-center gap-1 rounded px-1.5 py-0.5 leading-none"
              style={chipStyle(item?.color)}
            >
              {name}
              <button
                type="button"
                className="comp-chip-select__chip-x opacity-70 hover:opacity-100"
                onClick={(e) => { e.stopPropagation(); removeChip(name); }}
              >
                <X size={11} />
              </button>
            </span>
          );
        })}
        {value.length === 0 && (
          <span className="comp-chip-select__placeholder opacity-70 px-1">
            Add {label}…
          </span>
        )}
      </div>

      {/* Dropdown */}
      {open && createPortal(
        <div
          ref={menuRef}
          className="comp-chip-select__menu fixed z-[201] rounded-md border border-border py-1 shadow-md"
          style={{
            top: pos.top,
            left: pos.left,
            width: Math.max(pos.width, 200),
            // Inline theme var: the applet ships no CSS of its own, so a purge-only
            // Tailwind color like `bg-popover` may not resolve; the CSS var is
            // always defined on the host root the portal renders into.
            backgroundColor: "var(--popover)",
            color: "var(--popover-foreground)",
          }}
        >
          <div className="comp-chip-select__search px-2 pb-1">
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${label}s…`}
              autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
              className="w-full rounded border border-border/60 bg-background px-2 py-1 outline-none focus:border-primary/60"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (filtered.length > 0) toggle(filtered[0].name);
                  else if (query.trim() && !exactExists) openAdd();
                } else if (e.key === "Backspace" && !query && value.length) {
                  onChange(value.slice(0, -1));
                }
              }}
            />
          </div>
          <div className="comp-chip-select__options max-h-[240px] overflow-y-auto">
            {filtered.map((v) => {
              const selected = value.some((x) => x.toLowerCase() === v.name.toLowerCase());
              return (
                <div
                  key={v.name}
                  className="comp-chip-select__option flex items-center gap-2 px-3 py-1.5 cursor-pointer hover:bg-muted"
                  onMouseDown={(e) => { e.preventDefault(); toggle(v.name); }}
                >
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: v.color }} />
                  <span className="min-w-0 flex-1 truncate">{v.name}</span>
                  {selected && <Check size={13} className="shrink-0 text-primary" />}
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="comp-chip-select__empty px-3 py-1.5 opacity-70">
                No matching {label}s.
              </div>
            )}
          </div>
          {/* Pinned add row */}
          <button
            type="button"
            className="comp-chip-select__add flex w-full items-center gap-2 border-t border-border/40 px-3 py-1.5 text-left hover:bg-muted"
            onMouseDown={(e) => { e.preventDefault(); openAdd(); }}
          >
            <Plus size={13} className="opacity-70" />
            <span className="truncate">
              Add {label}{query.trim() && !exactExists ? ` "${query.trim()}"` : "…"}
            </span>
          </button>
        </div>,
        document.body,
      )}

      {addOpen && (
        <AddVocabModal
          kind={kind}
          initialName={query.trim()}
          existing={vocab}
          onCreate={(item) => {
            onCreateVocab(item);
            if (!value.some((v) => v.toLowerCase() === item.name.toLowerCase())) {
              onChange([...value, item.name]);
            }
            setQuery("");
          }}
          onClose={() => setAddOpen(false)}
        />
      )}
    </div>
  );
}
