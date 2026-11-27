import { useState } from "react";
import { Check } from "lucide-react";
import { Button, Input, Label, Modal } from "@rightplace/ui";
import { assignColor, type VocabItem } from "../lib/vocab.js";
import ColorGrid from "./ColorGrid.js";

interface AddVocabModalProps {
  kind: "role" | "tag";
  initialName?: string;
  existing: VocabItem[];
  onCreate: (item: VocabItem) => void;
  onClose: () => void;
}

export default function AddVocabModal({
  kind, initialName = "", existing, onCreate, onClose,
}: AddVocabModalProps) {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState(() => assignColor(existing));

  const trimmed = name.trim();
  const dup = existing.some((i) => i.name.trim().toLowerCase() === trimmed.toLowerCase());
  const canSubmit = trimmed.length > 0 && !dup;
  const label = kind === "role" ? "role" : "tag";

  const submit = () => {
    if (!canSubmit) return;
    onCreate({ name: trimmed, color });
    onClose();
  };

  return (
    <Modal open onClose={onClose} aria-label={`Add ${label}`} className="comp-add-vocab">
      <Modal.Header className="comp-add-vocab__header">Add {label}</Modal.Header>
      <Modal.Body className="comp-add-vocab__body">
        <div className="comp-add-vocab__name space-y-1.5">
          <Label>Name</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={kind === "role" ? "Client" : "VIP"}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); submit(); }
            }}
          />
          {dup && (
            <p className="comp-add-vocab__dup text-destructive opacity-90">
              A {label} named "{trimmed}" already exists.
            </p>
          )}
        </div>
        <div className="comp-add-vocab__color space-y-1.5">
          <Label>Color</Label>
          <ColorGrid value={color} onPick={setColor} />
        </div>
      </Modal.Body>
      <Modal.Footer className="comp-add-vocab__footer">
        <Button type="button" variant="outline" size="lg" onClick={onClose} className="flex-1">
          Cancel
        </Button>
        <Button type="button" size="lg" onClick={submit} disabled={!canSubmit} className="flex-1">
          <Check size={14} />
          Add {label}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
