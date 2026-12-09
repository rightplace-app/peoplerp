// Lists multi-selector for the person editor panel — chip-style like
// ChipSelect but sourced from PeopleList records and with NO create-new
// (lists are created from the sidebar; spec 2026-07-01-people-lists).

import { useState, useRef, useEffect } from "react";
import { X, Check, List } from "lucide-react";
import type { PeopleList } from "../types.js";
import { LIST_ICON_MAP } from "../lib/listIconData.js";

/** The list's chosen icon (colored) with a `List` fallback. */
export function ListIcon({ list, size }: { list: PeopleList; size: number }) {
  const Icon = (list.icon && LIST_ICON_MAP[list.icon]) || List;
  return list.color ? (
    <Icon size={size} className="shrink-0" style={{ color: list.color }} />
  ) : (
    <Icon size={size} className="shrink-0 opacity-70" />
  );
}

interface ListPickProps {
  lists: PeopleList[];
  /** Selected list ids. */
  value: string[];
  onChange: (next: string[]) => void;
}

export default function ListPick({ lists, value, onChange }: ListPickProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  const byId = new Map(lists.map((l) => [l.id, l]));

  return (
    <div ref={rootRef} className="comp-list-select relative w-full">
      <div
        className="comp-list-select__control flex min-h-[28px] w-full cursor-pointer flex-wrap items-center gap-1 rounded-md border border-border/60 bg-background px-1.5 py-1"
        onClick={() => setOpen((o) => !o)}
      >
        {value.map((id) => {
          const l = byId.get(id);
          if (!l) return null;
          return (
            <span
              key={id}
              className="comp-list-select__chip inline-flex items-center gap-1 rounded bg-foreground/10 px-1.5 py-0.5 leading-none"
            >
              <ListIcon list={l} size={11} />
              {l.name}
              <button
                type="button"
                className="opacity-70 hover:opacity-100"
                onClick={(e) => { e.stopPropagation(); toggle(id); }}
              >
                <X size={11} />
              </button>
            </span>
          );
        })}
        {value.length === 0 && (
          <span className="comp-list-select__placeholder px-1 opacity-70">
            {lists.length ? "Add to list…" : "No lists yet"}
          </span>
        )}
      </div>
      {open && lists.length > 0 && (
        <div
          className="comp-list-select__menu absolute left-0 right-0 bottom-full z-[210] mb-1 max-h-[200px] overflow-y-auto rounded-md border border-border py-1 shadow-md"
          style={{ backgroundColor: "var(--popover)", color: "var(--popover-foreground)" }}
        >
          {lists.map((l) => {
            const isSel = value.includes(l.id);
            return (
              <div
                key={l.id}
                className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-muted"
                onMouseDown={(e) => { e.preventDefault(); toggle(l.id); }}
              >
                <ListIcon list={l} size={13} />
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                <span className="shrink-0 opacity-70">{l.memberIds.length}</span>
                {isSel && <Check size={13} className="shrink-0 text-primary" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
