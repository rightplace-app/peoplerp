// Activity tab: inline note composer + the merged timeline. Persisted
// events render instantly; email history streams in behind a quiet row.
// The filter row also carries Tasks next to All and Notes (owner, 2026-11-25).

import { useState, useEffect, useMemo, useCallback, useRef, type ReactNode } from "react";
import { Check, Loader2, RefreshCw, ChevronDown } from "lucide-react";
import { Textarea, useToast, useConfirm, SegmentedToggle } from "@rightplace/ui";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import type { Person, NoteEntry } from "../../types.js";
import { buildTimeline, dayLabel, type TimelineEvent } from "../../lib/timeline.js";
import { fetchEmailEvents, invalidateEmailCache, type EmailFetchResult } from "../../lib/emailTimeline.js";
import TimelineRow from "./TimelineRow.js";

export interface ActivityTabProps {
  ctx: AppletCtx;
  person: Person;
  onNotesChange: (personId: string, notes: NoteEntry[]) => Promise<void>;
  /** Open the inline email reader (owned by the panel) for a timeline email. */
  onOpenEmail: (threadId: number | null, messageId: number, accountId: number) => void;
  /** The person's follow-up tasks, shown as the filter row's third segment. */
  tasks?: { openCount: number; content: ReactNode };
}

const logActivity = (ctx: AppletCtx, title: string, severity = "info") =>
  void ctx.events.emit("activity.log", { title, severity }).catch(() => {});

/** How many recent (non-pinned) events to show before "Show older". */
const TIMELINE_LIMIT = 30;
type ActivityFilter = "all" | "notes" | "tasks";

/** Grow the note composer to fit its content, up to 15 rows, then scroll. */
const COMPOSER_MAX_ROWS = 15;
function autoGrowComposer(el: HTMLTextAreaElement | null) {
  if (!el) return;
  const cs = getComputedStyle(el);
  const lineHeight = parseFloat(cs.lineHeight) || 20;
  const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const max = lineHeight * COMPOSER_MAX_ROWS + padY;
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, max)}px`;
  el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
}

export default function ActivityTab({ ctx, person, onNotesChange, onOpenEmail, tasks }: ActivityTabProps) {
  const toast = useToast();
  const confirm = useConfirm();
  const [composer, setComposer] = useState("");
  const [saving, setSaving] = useState(false);
  const [emailResult, setEmailResult] = useState<EmailFetchResult | null>(null);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [showAll, setShowAll] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  // Reset the "show older" expander when the person or filter changes.
  useEffect(() => setShowAll(false), [person.id, filter]);

  // Keep the composer height in sync with its content (grows to 15 rows,
  // then scrolls); also collapses back after the note is sent/cleared.
  useEffect(() => autoGrowComposer(composerRef.current), [composer]);

  const loadEmail = useCallback(
    async (force = false) => {
      if (force) invalidateEmailCache(person.id);
      setLoadingEmail(true);
      try {
        setEmailResult(await fetchEmailEvents(ctx, person));
      } finally {
        setLoadingEmail(false);
      }
    },
    [ctx, person],
  );

  useEffect(() => {
    setEmailResult(null);
    void loadEmail();
  }, [person.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const timeline = useMemo(() => buildTimeline(person, emailResult?.events ?? []), [person, emailResult]);

  const mutateNotes = useCallback(
    async (next: NoteEntry[], activityTitle: string, severity?: string) => {
      await onNotesChange(person.id, next);
      logActivity(ctx, activityTitle, severity);
    },
    [onNotesChange, person.id, ctx],
  );

  const addNote = async () => {
    const body = composer.trim();
    if (!body || saving) return;
    setSaving(true);
    try {
      const now = Date.now();
      const entry: NoteEntry = {
        id: crypto.randomUUID ? crypto.randomUUID() : `n_${now}`,
        body: body.slice(0, 10000),
        createdAt: now,
        updatedAt: now,
      };
      await mutateNotes([entry, ...person.notes], `Added note on ${person.name || "person"}`);
      setComposer("");
      toast({ title: "Note added", severity: "success" });
    } finally {
      setSaving(false);
    }
  };

  const pinToggle = (noteId: string) =>
    void mutateNotes(
      person.notes.map((n) => (n.id === noteId ? { ...n, pinned: !n.pinned } : n)),
      `Pinned note on ${person.name || "person"}`,
    );

  const editNote = (noteId: string, body: string) => {
    if (!body) return;
    void mutateNotes(
      person.notes.map((n) => (n.id === noteId ? { ...n, body, updatedAt: Date.now() } : n)),
      `Edited note on ${person.name || "person"}`,
    );
  };

  const deleteNote = async (noteId: string) => {
    const ok = await confirm({ title: "Delete note", description: "This cannot be undone.", variant: "danger" });
    if (!ok) return;
    await mutateNotes(
      person.notes.filter((n) => n.id !== noteId),
      `Deleted note on ${person.name || "person"}`,
      "warning",
    );
  };

  const openThread = (threadId: number | null, messageId: number, accountId: number) =>
    onOpenEmail(threadId, messageId, accountId);

  // Filter the flat event stream, then window it to the most recent N.
  const filteredEvents = useMemo(
    () => filter === "all" ? timeline.events : timeline.events.filter((ev) => ev.kind === "note"),
    [timeline.events, filter],
  );
  const visibleEvents = showAll ? filteredEvents : filteredEvents.slice(0, TIMELINE_LIMIT);
  const hiddenCount = filteredEvents.length - visibleEvents.length;

  // Per-filter counts shown next to the segment labels.
  const notesCount = person.notes.length;
  const allCount = timeline.events.length + timeline.pinned.length;
  const countLabel = (text: string, n: number) => (
    <span>
      {text}
      <span className="ml-1 opacity-70">{n}</span>
    </span>
  );

  const groups = useMemo(() => {
    const out: { label: string; events: TimelineEvent[] }[] = [];
    for (const ev of visibleEvents) {
      const label = dayLabel(ev.at);
      const last = out[out.length - 1];
      if (last && last.label === label) last.events.push(ev);
      else out.push({ label, events: [ev] });
    }
    return out;
  }, [visibleEvents]);

  const rowHandlers = {
    onPinToggle: pinToggle,
    onEditNote: editNote,
    onDeleteNote: (id: string) => void deleteNote(id),
    onOpenThread: openThread,
  };
  const empty = filteredEvents.length === 0 && timeline.pinned.length === 0 && !loadingEmail;
  const showTasks = filter === "tasks" && !!tasks;

  return (
    <div className="comp-person-timeline flex h-full min-h-0 flex-col">
      <div className="comp-person-timeline__composer shrink-0 border-b border-border/40 p-3">
        <div className="flex items-end gap-2">
          <Textarea
            ref={composerRef}
            value={composer}
            rows={1}
            placeholder="Add a note…"
            className="min-h-[32px] flex-1 resize-none"
            onChange={(e) => setComposer(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void addNote();
              }
            }}
          />
          <button
            type="button"
            title="Save note"
            onClick={() => void addNote()}
            disabled={saving || !composer.trim()}
            className="comp-person-timeline__save flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-foreground/[0.06] hover:bg-foreground/10 disabled:opacity-70"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} className="opacity-70" />}
          </button>
        </div>
      </div>
      <div className="comp-person-timeline__filter shrink-0 flex items-center gap-2 border-b border-border/40 px-3 py-1.5">
        <SegmentedToggle<ActivityFilter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: countLabel("All", allCount) },
            { value: "notes", label: countLabel("Notes", notesCount) },
            ...(tasks ? [{ value: "tasks" as const, label: countLabel("Tasks", tasks.openCount) }] : []),
          ]}
        />
        <button
          type="button"
          title="Refresh email history"
          onClick={() => void loadEmail(true)}
          className="comp-person-timeline__refresh ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-md hover:bg-foreground/5"
        >
          <RefreshCw size={13} className={`opacity-70 ${loadingEmail ? "animate-spin" : ""}`} />
        </button>
      </div>

      {showTasks ? (
        <div className="comp-person-timeline__tasks flex min-h-0 flex-1 flex-col">{tasks!.content}</div>
      ) : (
      <div className="comp-person-timeline__list min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
        {timeline.pinned.length > 0 && (
          <>
            <div className="comp-person-timeline__day px-2 pt-1 font-medium opacity-70">Pinned</div>
            {timeline.pinned.map((ev, i) => (
              <TimelineRow key={`pin-${i}`} event={ev} {...rowHandlers} />
            ))}
          </>
        )}
        {groups.map((g) => (
          <div key={g.label}>
            <div className="comp-person-timeline__day px-2 pt-2 font-medium opacity-70">{g.label}</div>
            {g.events.map((ev, i) => (
              <TimelineRow key={`${g.label}-${i}`} event={ev} {...rowHandlers} />
            ))}
          </div>
        ))}
        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="comp-person-timeline__more mx-2 my-1 flex items-center gap-1 rounded px-1.5 py-1 text-primary hover:bg-foreground/10"
          >
            <ChevronDown size={13} />
            Show older ({hiddenCount})
          </button>
        )}
        {showAll && filteredEvents.length > TIMELINE_LIMIT && (
          <button
            type="button"
            onClick={() => setShowAll(false)}
            className="comp-person-timeline__less mx-2 my-1 rounded px-1.5 py-1 text-primary hover:bg-foreground/10"
          >
            Show less
          </button>
        )}
        {loadingEmail && (
          <div className="flex items-center gap-2 px-2 py-2 opacity-70">
            <Loader2 size={13} className="animate-spin" /> Loading email history…
          </div>
        )}
        {!loadingEmail && emailResult && emailResult.errors.length > 0 && (
          <button
            type="button"
            onClick={() => void loadEmail(true)}
            className="comp-person-timeline__error w-full rounded-md bg-destructive/10 px-3 py-2 text-left text-destructive"
          >
            Couldn't load some email history · Retry
          </button>
        )}
        {empty && (
          <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-2 text-center">
            <p className="opacity-70">No activity yet. Add a note to start the timeline.</p>
            <button type="button" className="text-primary" onClick={() => composerRef.current?.focus()}>
              Write the first note
            </button>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
