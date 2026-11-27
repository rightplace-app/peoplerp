import { useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { Button } from "@rightplace/ui";
import {
  Mail, Globe, ShoppingBag, CreditCard, ShoppingCart, Send,
  Check, Loader2, RefreshCw, ChevronRight,
} from "lucide-react";
import { ADAPTERS, adapterByType } from "../sources/adapters.js";
import type { SourceResource } from "../sources/types.js";

/** Per-source available-record count: pending → number, or "error". */
type CountState = number | "loading" | "error";

const ICONS: Record<string, typeof Mail> = {
  Mail,
  Globe,
  ShoppingBag,
  ShoppingCart,
  CreditCard,
  Send,
};

interface SourcesSettingsProps {
  ctx: AppletCtx;
  selected: string[];
  syncing: boolean;
  statusLabel: string | null;
  errorTitle?: string;
  readOnly?: boolean;
  /** Persist the new selection and sync from it. */
  onSave: (selected: string[]) => Promise<void> | void;
}

interface Group {
  type: string;
  label: string;
  icon: string;
  resources: SourceResource[];
}

export default function SourcesSettings({
  ctx,
  selected,
  syncing,
  statusLabel,
  errorTitle,
  readOnly = false,
  onSave,
}: SourcesSettingsProps) {
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<Group[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set(selected));
  const [saving, setSaving] = useState(false);
  const [expandedTypes, setExpandedTypes] = useState<Set<string>>(new Set());
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());

  // Available-record counts per `${type}:${resourceId}`, fetched lazily when a
  // source group is expanded (so opening settings costs nothing). Counts are
  // loaded through each adapter's normal fetch path, including pagination.
  const [counts, setCounts] = useState<Record<string, CountState>>({});
  // Keys whose fetch has already been kicked off (survives re-renders).
  const startedRef = useRef<Set<string>>(new Set());

  const ensureCount = useCallback(
    (type: string, resourceId: string) => {
      const key = `${type}:${resourceId}`;
      if (startedRef.current.has(key)) return;
      const adapter = adapterByType(type);
      if (!adapter) return;
      startedRef.current.add(key);
      setCounts((c) => ({ ...c, [key]: "loading" }));
      adapter
        .fetch(ctx, resourceId)
        .then((recs) => setCounts((c) => ({ ...c, [key]: recs.length })))
        .catch(() => setCounts((c) => ({ ...c, [key]: "error" })));
    },
    [ctx],
  );

  useEffect(() => {
    setPicked(new Set(selected));
  }, [selected]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      const results = await Promise.all(
        ADAPTERS.map(async (a) => {
          let resources: SourceResource[] = [];
          try {
            resources = await a.listResources(ctx);
          } catch {
            resources = [];
          }
          return { type: a.type, label: a.label, icon: a.icon, resources };
        }),
      );
      if (cancelled) return;
      // Auto-expand types (and parent nodes) that already have a selection.
      const et = new Set<string>();
      const en = new Set<string>();
      const sel = new Set(selected);
      for (const g of results) {
        for (const r of g.resources) {
          if (sel.has(`${g.type}:${r.resourceId}`)) {
            et.add(g.type);
            if (r.parentId) en.add(r.parentId);
          }
        }
      }
      setGroups(results);
      setExpandedTypes(et);
      setExpandedNodes(en);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [ctx, selected]);

  // Kick off count fetches for every currently-visible source row (a row is
  // visible when its type is expanded, and child rows when their parent node is
  // expanded too). `ensureCount` dedupes, so re-runs are cheap.
  useEffect(() => {
    for (const g of groups) {
      if (!expandedTypes.has(g.type)) continue;
      const tops = g.resources.filter((r) => !r.parentId);
      for (const t of tops) {
        ensureCount(g.type, t.resourceId);
        if (expandedNodes.has(t.resourceId)) {
          for (const kid of g.resources.filter((r) => r.parentId === t.resourceId)) {
            ensureCount(g.type, kid.resourceId);
          }
        }
      }
    }
  }, [groups, expandedTypes, expandedNodes, ensureCount]);

  const toggle = (key: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSet = (setter: typeof setExpandedTypes, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(Array.from(picked));
    } finally {
      setSaving(false);
    }
  };

  const anyResources = groups.some((g) => g.resources.length > 0);
  const dirty = picked.size !== selected.length || selected.some((k) => !picked.has(k));

  // Recursive tree row: a checkbox + label, with an expand chevron when the
  // node has children (newsletter "All subscribers" → categories).
  const renderNode = (g: Group, node: SourceResource, depth: number): ReactNode => {
    const key = `${g.type}:${node.resourceId}`;
    const kids = g.resources.filter((r) => r.parentId === node.resourceId);
    const hasKids = kids.length > 0;
    const nodeExpanded = expandedNodes.has(node.resourceId);
    return (
      <div key={key} className="page-people-settings__node">
        <div
          className="flex items-center rounded-md hover:bg-foreground/5"
          style={{ paddingLeft: depth * 18 }}
        >
          {hasKids ? (
            <button
              type="button"
              onClick={() => toggleSet(setExpandedNodes, node.resourceId)}
              className="flex h-6 w-6 shrink-0 items-center justify-center"
            >
              <ChevronRight size={13} className={`opacity-70 ${nodeExpanded ? "rotate-90" : ""}`} />
            </button>
          ) : (
            <span className="w-6 shrink-0" />
          )}
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-1 py-1.5">
            <input
              type="checkbox"
              checked={picked.has(key)}
              onChange={() => toggle(key)}
              disabled={readOnly}
              className="h-4 w-4 shrink-0 accent-primary"
            />
            <span className="truncate">{node.label}</span>
          </label>
          {(() => {
            const c = counts[key];
            if (c === "loading") {
              return <Loader2 size={12} className="page-people-settings__count-loading mr-2 shrink-0 animate-spin opacity-70" />;
            }
            if (typeof c === "number") {
              return (
                <span
                  className="page-people-settings__count mr-2 shrink-0 rounded-full bg-foreground/10 px-1.5 leading-none opacity-70"
                  title={`${c} item${c === 1 ? "" : "s"} available`}
                >
                  {c}
                </span>
              );
            }
            return null; // not yet visible, or errored
          })()}
        </div>
        {hasKids && nodeExpanded && kids.map((c) => renderNode(g, c, depth + 1))}
      </div>
    );
  };

  return (
    <div className="page-people-settings h-full flex flex-col bg-background">
      {/* Body */}
      <div className="page-people-settings__body flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto max-w-[560px] px-5 py-5 space-y-4">
          <div className="space-y-1">
            <h2 className="font-semibold tracking-tight">Sync sources</h2>
            <p className="opacity-70">
              Choose which accounts, sites, and stores to import people from. People
              are matched by email; your manual edits are never overwritten.
            </p>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 py-8 justify-center opacity-70">
              <Loader2 size={16} className="animate-spin" />
              Finding sources…
            </div>
          ) : !anyResources ? (
            <p className="rounded-md bg-foreground/[0.03] px-3 py-6 text-center opacity-70">
              No connected sources found. Add an email account, WordPress site, or
              store first.
            </p>
          ) : (
            <div className="space-y-2">
              {groups
                .filter((g) => g.resources.length > 0)
                .map((g) => {
                  const Icon = ICONS[g.icon] ?? Globe;
                  const typeExpanded = expandedTypes.has(g.type);
                  const selCount = g.resources.filter((r) =>
                    picked.has(`${g.type}:${r.resourceId}`),
                  ).length;
                  const tops = g.resources.filter((r) => !r.parentId);
                  return (
                    <div
                      key={g.type}
                      className="page-people-settings__group rounded-md border border-border/40"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSet(setExpandedTypes, g.type)}
                        className="page-people-settings__type flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-foreground/5"
                      >
                        <ChevronRight
                          size={14}
                          className={`opacity-70 ${typeExpanded ? "rotate-90" : ""}`}
                        />
                        <Icon size={14} className="opacity-70" />
                        <span className="flex-1 font-medium">{g.label}</span>
                        {selCount > 0 && (
                          <span className="page-people-settings__badge rounded-full bg-primary/15 px-1.5 leading-none text-primary">
                            {selCount}
                          </span>
                        )}
                      </button>
                      {typeExpanded && (
                        <div className="page-people-settings__type-body border-t border-border/40 p-1">
                          {tops.map((n) => renderNode(g, n, 0))}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}

          {/* Actions */}
          <div className="page-people-settings__actions flex items-center gap-3 pt-1">
            <Button
              type="button"
              onClick={handleSave}
              disabled={readOnly || saving || syncing || loading || !dirty}
              className="gap-1.5"
            >
              {saving || syncing ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Check size={14} />
              )}
              Save &amp; sync
            </Button>
            {statusLabel && (
              <span
                className="page-people-settings__status flex items-center gap-1.5 opacity-70"
                title={errorTitle}
              >
                {syncing && <RefreshCw size={13} className="animate-spin" />}
                {statusLabel}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
