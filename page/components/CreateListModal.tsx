// Create-list modal (spec 2026-07-01-people-lists). Name + "Start with":
//   1. Empty list (default)
//   2. From All people: everyone, or one of the All People table's saved
//      views (the view's filters + search are evaluated against the data)
//   3. Filter by source / tags / roles (OR within a category, AND across;
//      evaluated ONCE at creation — lists are static snapshots).

import { useState, useMemo, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Check, Loader2, ListPlus, ChevronDown } from "lucide-react";
import {
  Button, Input, Label,
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem, SelectGroup, SelectLabel,
} from "@rightplace/ui";
import { applyTableFilters, type ColumnDef, type TableView } from "@rightplace/smart-table";
import type { Person } from "../types.js";
import { chipStyle, vocabIndex, type Vocab } from "../lib/vocab.js";
import ListIconPicker from "./ListIconPicker.js";

type SeedMode = "empty" | "view" | "filter";

/** Sentinel for the plain "All people" (everyone) choice in the view picker. */
const ALL_PEOPLE = "__all__";

interface PickOption {
  value: string;
  label: string;
  color?: string;
}

interface CreateListModalProps {
  people: Person[];
  vocab: Vocab;
  /** Labels per source type (adapter label), e.g. { "wp-users": "WordPress users" }. */
  sourceLabels: Record<string, string>;
  /** The All People table's saved views (seed source for the view picker). */
  views: TableView[];
  /** The All People table's columns — needed to evaluate a view's filters. */
  columns: ColumnDef<Person>[];
  onClose: () => void;
  onCreate: (
    name: string,
    memberIds: string[],
    icon: string | null,
    color: string | null,
  ) => Promise<void> | void;
}

/** Chip multi-pick with a dropdown of checkable options. */
function PickChips({
  placeholder, options, selected, onChange,
}: {
  placeholder: string;
  options: PickOption[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const byValue = useMemo(() => new Map(options.map((o) => [o.value, o])), [options]);
  const toggle = (value: string) =>
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);

  return (
    <div ref={rootRef} className="comp-list-pick relative">
      <div
        className="comp-list-pick__control flex min-h-[28px] w-full cursor-pointer flex-wrap items-center gap-1 rounded-md border border-border/60 bg-background px-1.5 py-1"
        onClick={() => setOpen((o) => !o)}
      >
        {selected.map((v) => {
          const opt = byValue.get(v);
          return (
            <span
              key={v}
              className="comp-list-pick__chip inline-flex items-center gap-1 rounded px-1.5 py-0.5 leading-none"
              style={chipStyle(opt?.color)}
            >
              {opt?.label ?? v}
              <button
                type="button"
                className="opacity-70 hover:opacity-100"
                onClick={(e) => { e.stopPropagation(); toggle(v); }}
              >
                <X size={11} />
              </button>
            </span>
          );
        })}
        {selected.length === 0 && (
          <span className="comp-list-pick__placeholder px-1 opacity-70">{placeholder}</span>
        )}
        <ChevronDown size={13} className="ml-auto shrink-0 opacity-70" />
      </div>
      {open && (
        <div
          className="comp-list-pick__menu absolute left-0 right-0 top-full z-[210] mt-1 max-h-[200px] overflow-y-auto rounded-md border border-border py-1 shadow-md"
          style={{ backgroundColor: "var(--popover)", color: "var(--popover-foreground)" }}
        >
          {options.length === 0 && (
            <div className="px-3 py-1.5 opacity-70">Nothing available.</div>
          )}
          {options.map((o) => {
            const isSel = selected.includes(o.value);
            return (
              <div
                key={o.value}
                className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-muted"
                onMouseDown={(e) => { e.preventDefault(); toggle(o.value); }}
              >
                {o.color && (
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: o.color }} />
                )}
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {isSel && <Check size={13} className="shrink-0 text-primary" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function CreateListModal({
  people, vocab, sourceLabels, views, columns, onClose, onCreate,
}: CreateListModalProps) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [mode, setMode] = useState<SeedMode>("empty");
  const [seedView, setSeedView] = useState<string>(ALL_PEOPLE);
  const [selSources, setSelSources] = useState<string[]>([]);
  const [selTags, setSelTags] = useState<string[]>([]);
  const [selRoles, setSelRoles] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Options: source types present in the data; tags/roles = vocab ∪ in-use.
  const sourceOptions = useMemo<PickOption[]>(() => {
    const types = new Set<string>();
    for (const p of people) for (const s of p.sources) types.add(s.type);
    return Array.from(types).sort().map((t) => ({ value: t, label: sourceLabels[t] ?? t }));
  }, [people, sourceLabels]);

  const tagOptions = useMemo<PickOption[]>(() => {
    const idx = vocabIndex(vocab.tags);
    const names = new Map<string, PickOption>();
    for (const v of vocab.tags) names.set(v.name.toLowerCase(), { value: v.name, label: v.name, color: v.color });
    for (const p of people)
      for (const t of p.tags) {
        const k = t.toLowerCase();
        if (!names.has(k)) names.set(k, { value: t, label: t, color: idx.get(k)?.color });
      }
    return Array.from(names.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [people, vocab.tags]);

  const roleOptions = useMemo<PickOption[]>(() => {
    const idx = vocabIndex(vocab.roles);
    const names = new Map<string, PickOption>();
    for (const v of vocab.roles) names.set(v.name.toLowerCase(), { value: v.name, label: v.name, color: v.color });
    for (const p of people)
      for (const r of p.roles) {
        const k = r.toLowerCase();
        if (!names.has(k)) names.set(k, { value: r, label: r, color: idx.get(k)?.color });
      }
    return Array.from(names.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [people, vocab.roles]);

  // Live membership preview for the chosen mode.
  const seedIds = useMemo<string[]>(() => {
    if (mode === "empty") return [];
    if (mode === "view") {
      if (seedView === ALL_PEOPLE) return people.map((p) => p.id);
      const v = views.find((x) => x.id === seedView);
      if (!v) return [];
      // Same filter + search pass a mounted table runs for this view.
      return applyTableFilters(people, columns, v.filters, v.globalSearch ?? "").map((p) => p.id);
    }
    const lowerTags = selTags.map((t) => t.toLowerCase());
    const lowerRoles = selRoles.map((r) => r.toLowerCase());
    return people
      .filter((p) => {
        // OR within a category, AND across categories; empty category = pass.
        if (selSources.length && !p.sources.some((s) => selSources.includes(s.type))) return false;
        if (lowerTags.length && !p.tags.some((t) => lowerTags.includes(t.toLowerCase()))) return false;
        if (lowerRoles.length && !p.roles.some((r) => lowerRoles.includes(r.toLowerCase()))) return false;
        return true;
      })
      .map((p) => p.id);
  }, [mode, seedView, views, columns, people, selSources, selTags, selRoles]);

  const canSubmit = name.trim().length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) {
      setError("List name is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onCreate(name.trim(), seedIds, icon, color);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const modeRow = (m: SeedMode, label: string, sub?: string) => (
    <label
      className={`comp-create-list__mode flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 ${
        mode === m ? "border-primary/50 bg-primary/5" : "border-border/40 hover:bg-foreground/[0.03]"
      }`}
    >
      <input
        type="radio"
        name="seed-mode"
        checked={mode === m}
        onChange={() => setMode(m)}
        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-primary"
      />
      <span className="min-w-0">
        <span className="block font-medium">{label}</span>
        {sub && <span className="block opacity-70">{sub}</span>}
      </span>
    </label>
  );

  return createPortal(
    <div className="comp-create-list fixed inset-0 z-[100] flex items-center justify-center">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={saving ? undefined : onClose}
      />
      <div
        className="relative w-full max-w-[480px] rounded-xl border border-border/40 bg-background shadow-sm"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/10">
              <ListPlus size={15} className="text-primary" />
            </div>
            <h2 className="font-semibold tracking-tight">New List</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-foreground/5"
          >
            <X size={14} className="opacity-70" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col">
          <div className="space-y-4 px-5 pb-1">
            <div className="space-y-1.5">
              <Label>Name</Label>
              <div className="flex items-center gap-2">
                <ListIconPicker
                  icon={icon}
                  color={color}
                  onChange={(i, c) => {
                    setIcon(i);
                    setColor(c);
                  }}
                />
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VIP clients"
                  autoFocus
                  className="flex-1"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Start with</Label>
              <div className="space-y-1.5">
                {modeRow("empty", "Empty list", "Add people later.")}
                {modeRow("view", "From All people", "Everyone, or one of your saved views.")}
                {modeRow("filter", "Filter by", "Pick sources, tags, or roles to seed from.")}
              </div>
            </div>

            {mode === "view" && (
              <div className="comp-create-list__view space-y-1 rounded-md bg-foreground/[0.03] p-3">
                <Label>Seed from</Label>
                <Select value={seedView} onValueChange={setSeedView}>
                  <SelectTrigger className="comp-create-list__view-trigger w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_PEOPLE}>All people</SelectItem>
                    {views.length > 0 && (
                      <SelectGroup>
                        <SelectLabel>Views</SelectLabel>
                        {views.map((v) => (
                          <SelectItem key={v.id} value={v.id}>
                            {v.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}

            {mode === "filter" && (
              <div className="comp-create-list__filters space-y-2.5 rounded-md bg-foreground/[0.03] p-3">
                <div className="space-y-1">
                  <Label>Source</Label>
                  <PickChips
                    placeholder="Any source…"
                    options={sourceOptions}
                    selected={selSources}
                    onChange={setSelSources}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Tags</Label>
                  <PickChips
                    placeholder="Any tag…"
                    options={tagOptions}
                    selected={selTags}
                    onChange={setSelTags}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Roles</Label>
                  <PickChips
                    placeholder="Any role…"
                    options={roleOptions}
                    selected={selRoles}
                    onChange={setSelRoles}
                  />
                </div>
              </div>
            )}

            {mode !== "empty" && (
              <p className="opacity-70">
                {seedIds.length} {seedIds.length === 1 ? "person" : "people"} will be added.
              </p>
            )}

            {error && (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-destructive">{error}</p>
            )}
          </div>

          {/* Footer */}
          <div className="flex gap-2 px-5 py-4">
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={onClose}
              disabled={saving}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={saving || !canSubmit} className="flex-1">
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              Create List
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
