// Read-only person details with an action to open the edit form.
import {
  Mail, Building2, Briefcase, StickyNote, Pencil,
  Globe, ShoppingBag, ShoppingCart, CreditCard, Send,
} from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@rightplace/ui";
import type { Person } from "../../types.js";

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

function Row({ icon: Icon, children }: { icon: typeof Mail; children: ReactNode }) {
  return (
    <div className="comp-person-details-summary__row flex items-center gap-2.5 min-w-0">
      <Icon size={14} className="shrink-0 opacity-70" />
      <span className="min-w-0 truncate">{children}</span>
    </div>
  );
}

export default function PersonDetailsSummary({ person, onEdit }: {
  person: Person;
  onEdit?: () => void;
}) {
  const rolesText = person.roles.join(" · ");

  return (
    <div className="comp-person-details-summary min-h-0 flex-1 overflow-y-auto">
      <div className="comp-person-details-summary__section flex items-start gap-2 border-b-[0.5px] border-header-border px-4 py-3">
        <div className="comp-person-details-summary__contact min-w-0 flex-1 space-y-2">
          {person.emails.map((email) => <Row key={email} icon={Mail}>{email}</Row>)}
          {person.company && <Row icon={Building2}>{person.company}</Row>}
          {rolesText && <Row icon={Briefcase}>{rolesText}</Row>}
        </div>
        {onEdit && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="comp-person-details-summary__edit shrink-0"
            aria-label="Edit details"
            title="Edit details"
            onClick={onEdit}
          >
            <Pencil size={14} />
          </Button>
        )}
      </div>

      {/* Tags */}
      {person.tags.length > 0 && (
        <div className="comp-person-details-summary__section px-4 py-3 border-b-[0.5px] border-header-border">
          <div className="flex flex-wrap gap-1">
            {person.tags.map((t) => (
              <span
                key={t}
                className="comp-person-details-summary__tag rounded px-1.5 py-0.5 bg-foreground/10 leading-none"
              >
                {t}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Linked sources */}
      {person.sources.length > 0 && (
        <div className="comp-person-details-summary__section px-4 py-3 border-b-[0.5px] border-header-border space-y-1.5">
          <div className="font-medium opacity-70">Linked sources</div>
          {person.sources.map((s) => {
            const Icon = SOURCE_ICON[s.type] ?? Globe;
            return (
              <div key={s.key} className="flex items-center gap-2.5 min-w-0">
                <Icon size={14} className="shrink-0 opacity-70" />
                <span className="min-w-0 flex-1 truncate">{s.resourceLabel}</span>
                <span className="shrink-0 opacity-70">{relTime(s.syncedAt)}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Notes */}
      {person.notes.length > 0 && (
        <div className="comp-person-details-summary__section px-4 py-3 space-y-1.5">
          <div className="flex items-center gap-2 font-medium opacity-70">
            <StickyNote size={14} />
            Notes
          </div>
          {[...person.notes]
            .sort(
              (a, b) =>
                Number(b.pinned ?? false) - Number(a.pinned ?? false) || b.createdAt - a.createdAt,
            )
            .slice(0, 2)
            .map((n) => (
              <p key={n.id} className="comp-person-details-summary__note whitespace-pre-wrap opacity-90">
                {n.body}
              </p>
            ))}
        </div>
      )}
    </div>
  );
}
