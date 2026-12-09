import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Input } from "@rightplace/ui";
import { type Vocab, type VocabItem } from "../lib/vocab.js";
import AddVocabModal from "./AddVocabModal.js";
import ColorGrid from "./ColorGrid.js";

interface RolesTagsSettingsProps {
  vocab: Vocab;
  onChange: (next: Vocab) => void;
  readOnly?: boolean;
}

type Kind = "role" | "tag";

export default function RolesTagsSettings({ vocab, onChange, readOnly = false }: RolesTagsSettingsProps) {
  const [adding, setAdding] = useState<Kind | null>(null);

  const listOf = (k: Kind) => (k === "role" ? vocab.roles : vocab.tags);
  const setList = (k: Kind, items: VocabItem[]) =>
    onChange(k === "role" ? { ...vocab, roles: items } : { ...vocab, tags: items });

  const rename = (k: Kind, i: number, name: string) => {
    const items = listOf(k).slice();
    items[i] = { ...items[i], name };
    setList(k, items);
  };
  const recolor = (k: Kind, i: number, color: string) => {
    const items = listOf(k).slice();
    items[i] = { ...items[i], color };
    setList(k, items);
  };
  const remove = (k: Kind, i: number) => setList(k, listOf(k).filter((_, j) => j !== i));

  const section = (k: Kind, title: string) => {
    const items = listOf(k);
    return (
      <div className="comp-roles-tags-settings__section space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold tracking-tight">{title}</h2>
          <Button size="sm" variant="outline" className="gap-1.5" disabled={readOnly} onClick={() => setAdding(k)}>
            <Plus size={14} />
            Add {k}
          </Button>
        </div>
        {items.length === 0 ? (
          <p className="comp-roles-tags-settings__empty rounded-md bg-foreground/[0.03] px-3 py-5 text-center opacity-70">
            No {k}s yet. Add your first {k}.
          </p>
        ) : (
          <div className="comp-roles-tags-settings__list space-y-1">
            {items.map((it, i) => (
              <div
                key={`${it.name}-${i}`}
                className="comp-roles-tags-settings__row flex items-center gap-2 rounded-md border border-border/40 px-2 py-1.5"
              >
                <ColorSwatch color={it.color} onPick={(c) => recolor(k, i, c)} readOnly={readOnly} />
                <Input
                  value={it.name}
                  onChange={(e) => rename(k, i, e.target.value)}
                  disabled={readOnly}
                  className="h-7 flex-1"
                />
                <button
                  type="button"
                  title={`Delete ${k}`}
                  onClick={() => remove(k, i)}
                  disabled={readOnly}
                  className="comp-roles-tags-settings__del flex h-7 w-7 shrink-0 items-center justify-center rounded hover:bg-destructive/10"
                >
                  <Trash2 size={13} className="opacity-70" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="comp-roles-tags-settings h-full overflow-y-auto">
      <div className="mx-auto max-w-[560px] px-5 py-5 space-y-6">
        <p className="opacity-70">
          Predefine the roles and tags you assign to people. Each gets a color used
          across the table and the person editor. Values not defined here still show
          on people, as neutral chips.
        </p>
        {section("role", "Roles")}
        {section("tag", "Tags")}
      </div>

      {adding && (
        <AddVocabModal
          kind={adding}
          existing={listOf(adding)}
          onCreate={(item) => setList(adding, [...listOf(adding), item])}
          onClose={() => setAdding(null)}
        />
      )}
    </div>
  );
}

function ColorSwatch({ color, onPick, readOnly }: { color: string; onPick: (c: string) => void; readOnly: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="comp-roles-tags-settings__swatch relative shrink-0">
      <button
        type="button"
        title="Change color"
        onClick={() => setOpen((o) => !o)}
        disabled={readOnly}
        className="h-5 w-5 rounded-full"
        style={{ backgroundColor: color }}
      />
      {open && (
        <>
          <div className="fixed inset-0 z-[110]" onClick={() => setOpen(false)} />
          <div
            className="comp-roles-tags-settings__palette absolute left-0 top-6 z-[111] w-auto rounded-md border border-border p-2 shadow-md"
            style={{ backgroundColor: "var(--popover)" }}
          >
            <ColorGrid value={color} onPick={(c) => { onPick(c); setOpen(false); }} />
          </div>
        </>
      )}
    </div>
  );
}
