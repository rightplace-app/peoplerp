// Edit-list modal — triggered from the applet-local list context menu.
// Edits name + icon +
// color; the name row mirrors the New Project modal's icon-button + input
// layout (`comp-new-project-modal__field`).

import { useState } from "react";
import { createPortal } from "react-dom";
import { X, Check, Loader2, Pencil } from "lucide-react";
import { Button, Input, Label } from "@rightplace/ui";
import type { PeopleList } from "../types.js";
import ListIconPicker from "./ListIconPicker.js";

interface EditListModalProps {
  list: PeopleList;
  onClose: () => void;
  onSave: (name: string, icon: string | null, color: string | null) => Promise<void> | void;
}

export default function EditListModal({ list, onClose, onSave }: EditListModalProps) {
  const [name, setName] = useState(list.name);
  const [icon, setIcon] = useState<string | null>(list.icon);
  const [color, setColor] = useState<string | null>(list.color);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSubmit = name.trim().length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(name.trim(), icon, color);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="comp-edit-list fixed inset-0 z-[100] flex items-center justify-center">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={saving ? undefined : onClose}
      />
      <div
        className="relative w-full max-w-[400px] rounded-xl border border-border/40 bg-background shadow-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/10">
              <Pencil size={14} className="text-primary" />
            </div>
            <h2 className="font-semibold tracking-tight">Edit List</h2>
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
        <form onSubmit={handleSubmit}>
          <div className="comp-edit-list__field space-y-1.5 px-5 pb-1">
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
                autoFocus
                className="flex-1"
              />
            </div>
            {error && (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-destructive">{error}</p>
            )}
          </div>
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
              Save
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
