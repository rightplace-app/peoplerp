// Shared form for creating a person or editing the Details tab.

import { useState, useRef } from "react";
import { Button, Input, Label, useToast } from "@rightplace/ui";
import { Check, Loader2, Mail, Globe, ShoppingBag, ShoppingCart, CreditCard, Send, Upload, X } from "lucide-react";
import type { Person, PeopleList } from "../../types.js";
import { emptyPerson } from "../../types.js";
import type { Vocab, VocabItem } from "../../lib/vocab.js";
import ChipSelect from "../ChipSelect.js";
import ListPick from "../ListPick.js";
import PersonAvatar from "../PersonAvatar.js";

/** Downscale an image file to a compact square-ish JPEG data URL (≤256px). */
async function fileToAvatarDataUrl(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.readAsDataURL(file);
  });
  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const max = 256;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const cctx = canvas.getContext("2d");
      if (!cctx) return reject(new Error("Canvas unavailable."));
      cctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => reject(new Error("That file isn't a valid image."));
    img.src = dataUrl;
  });
}

export interface PersonDetailsFormProps {
  person: Person | null;
  onClose: () => void;
  onSave: (person: Person, listIds: string[]) => Promise<void> | void;
  vocab: Vocab;
  onCreateVocab: (kind: "role" | "tag", item: VocabItem) => void;
  lists: PeopleList[];
}

const SOURCE_ICON: Record<string, typeof Mail> = {
  email: Mail,
  "wp-users": Globe,
  "woo-customers": ShoppingCart,
  "shopify-customers": ShoppingBag,
  surecart: CreditCard,
  "bulk-email": Send,
};

function relTime(ms: number): string {
  if (!ms) return "";
  const mins = Math.floor((Date.now() - ms) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function splitTags(raw: string): string[] {
  return raw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

export default function PersonDetailsForm({
  person,
  onClose,
  onSave,
  vocab,
  onCreateVocab,
  lists,
}: PersonDetailsFormProps) {
  const toast = useToast();
  const isEdit = !!person;
  const [name, setName] = useState(person?.name ?? "");
  const [memberOf, setMemberOf] = useState(() =>
    person ? lists.filter((list) => list.memberIds.includes(person.id)).map((list) => list.id) : [],
  );
  const [primaryEmail, setPrimaryEmail] = useState(person?.primaryEmail ?? "");
  const [additionalEmails, setAdditionalEmails] = useState(() => person?.emails.join(", ") ?? "");
  const [phone, setPhone] = useState(person?.phone ?? "");
  const [company, setCompany] = useState(person?.company ?? "");
  const [roles, setRoles] = useState(person?.roles ?? []);
  const [tags, setTags] = useState(person?.tags ?? []);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(person?.avatarUrl ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // let the same file be re-selected later
    if (!file) return;
    try {
      setAvatarUrl(await fileToAvatarDataUrl(file));
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : String(err), severity: "error" });
    }
  };

  const canSubmit = name.trim().length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) {
      setError("Name is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const now = Date.now();
      const base = person ?? emptyPerson();
      const locked = new Set(base.lockedFields);
      const fillable: [keyof Person, string, string][] = [
        ["name", name.trim(), (base.name ?? "").trim()],
        ["phone", phone.trim(), (base.phone ?? "").trim()],
        ["company", company.trim(), (base.company ?? "").trim()],
      ];
      for (const [field, val, orig] of fillable) {
        if (val && val !== orig) locked.add(field as string);
      }
      if (roles.length) locked.add("roles");
      if (tags.length) locked.add("tags");
      const next: Person = {
        ...base,
        id: base.id || (crypto.randomUUID ? crypto.randomUUID() : String(now)),
        name: name.trim(),
        primaryEmail: primaryEmail.trim() || null,
        emails: splitTags(additionalEmails),
        phone: phone.trim() || null,
        company: company.trim() || null,
        roles,
        tags,
        avatarUrl,
        notes: base.notes,
        lockedFields: Array.from(locked),
        createdAt: base.createdAt || now,
        updatedAt: now,
      };
      await onSave(next, memberOf);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="comp-person-details__body flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <div className="comp-person-details__avatar flex flex-col items-center gap-1.5 pt-1">
          <button
            type="button"
            title="Upload a photo"
            onClick={() => fileRef.current?.click()}
            className="comp-person-details__avatar-btn group/av relative rounded-md"
          >
            <PersonAvatar avatarUrl={avatarUrl} email={primaryEmail || null} name={name || null} size={64} shape="square" />
            <span className="comp-person-details__avatar-overlay absolute inset-0 flex items-center justify-center rounded-md bg-black/45 opacity-0 group-hover/av:opacity-100">
              <Upload size={16} className="text-white" />
            </span>
          </button>
          <div className="comp-person-details__avatar-actions flex items-center gap-2">
            <button type="button" className="text-primary" onClick={() => fileRef.current?.click()}>
              {avatarUrl && avatarUrl.startsWith("data:") ? "Change photo" : "Upload photo"}
            </button>
            {avatarUrl && avatarUrl.startsWith("data:") && (
              <button
                type="button"
                className="inline-flex items-center gap-1 opacity-70 hover:opacity-100"
                onClick={() => setAvatarUrl(null)}
              >
                <X size={12} />
                Remove
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void pickAvatar(e)}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" autoFocus />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <Label>Email</Label>
            <Input
              type="email"
              value={primaryEmail}
              onChange={(e) => setPrimaryEmail(e.target.value)}
              placeholder="jane@example.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Phone</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555 0100" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Additional emails</Label>
          <Input
            value={additionalEmails}
            onChange={(e) => setAdditionalEmails(e.target.value)}
            placeholder="alt@example.com, work@example.com (comma-separated)"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <Label>Company</Label>
            <Input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="RightPlace" />
          </div>
          <div className="space-y-1.5">
            <Label>Roles</Label>
            <ChipSelect
              kind="role"
              value={roles}
              vocab={vocab.roles}
              onChange={setRoles}
              onCreateVocab={(item) => onCreateVocab("role", item)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Tags</Label>
          <ChipSelect
            kind="tag"
            value={tags}
            vocab={vocab.tags}
            onChange={setTags}
            onCreateVocab={(item) => onCreateVocab("tag", item)}
          />
        </div>
        {isEdit && person && person.sources.length > 0 && (
          <div className="comp-person-details__sources space-y-1.5">
            <Label>Linked sources</Label>
            <div className="space-y-1">
              {person.sources.map((s) => {
                const Icon = SOURCE_ICON[s.type] ?? Globe;
                return (
                  <div
                    key={s.key}
                    className="comp-person-details__source flex items-center gap-2.5 rounded-md bg-foreground/[0.03] px-3 py-2"
                  >
                    <Icon size={14} className="shrink-0 opacity-70" />
                    <span className="min-w-0 flex-1 truncate">{s.resourceLabel}</span>
                    {s.email && <span className="shrink-0 truncate opacity-70">{s.email}</span>}
                    <span className="shrink-0 opacity-70">{relTime(s.syncedAt)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <div className="comp-person-details__lists space-y-1.5">
          <Label>Lists</Label>
          <ListPick lists={lists} value={memberOf} onChange={setMemberOf} />
        </div>
        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-destructive">{error}</p>}
      </div>

      <div className="comp-person-details__footer flex shrink-0 gap-2 border-t border-border/40 px-4 py-3">
        <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={saving} className="flex-1">
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving || !canSubmit} className="flex-1">
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          {saving ? "Saving..." : isEdit ? "Save" : "Add Person"}
        </Button>
      </div>
    </form>
  );
}
