// One timeline event row. Notes get hover affordances (pin / edit / delete);
// emails show direction + a replied indicator and a "thread" affordance; logs
// (imported-source events) are informational. Each kind has its own accent
// color.

import { useState } from "react";
import { StickyNote, Mail, Send, Pin, MoreHorizontal, History, Reply } from "lucide-react";
import { Textarea, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@rightplace/ui";
import type { TimelineEvent } from "../../lib/timeline.js";

// Per-kind accent colors (inline styles — applet CSS can't rely on Tailwind
// purge resolving arbitrary color utilities).
const COLOR = {
  note: "#f59e0b", // amber
  log: "#8b5cf6", // violet
  received: "#3b82f6", // blue
  sent: "#10b981", // emerald
} as const;

const ICON_SIZE = 14;
const ICON_CLASS = "comp-person-timeline__icon shrink-0";
// Center against the first text line, even when the note wraps.
const ICON_LINE_OFFSET = `calc((1lh - ${ICON_SIZE}px) / 2)`;

function relTime(ms: number): string {
  const mins = Math.floor((Date.now() - ms) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const d = new Date(ms);
  return d.toLocaleDateString(
    undefined,
    d.getFullYear() === new Date().getFullYear()
      ? { month: "short", day: "numeric" }
      : { month: "short", day: "numeric", year: "numeric" },
  );
}

export interface TimelineRowProps {
  event: TimelineEvent;
  onPinToggle?: (noteId: string) => void;
  onEditNote?: (noteId: string, body: string) => void;
  onDeleteNote?: (noteId: string) => void;
  onOpenThread?: (threadId: number | null, messageId: number, accountId: number) => void;
}

export default function TimelineRow({ event, onPinToggle, onEditNote, onDeleteNote, onOpenThread }: TimelineRowProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  if (event.kind === "note") {
    const n = event.note;
    return (
      <div
        className="comp-person-timeline__row comp-person-timeline__row--note group flex items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-foreground/[0.03]"
        data-rp-type="people.timeline"
        data-rp-id={`note:${n.id}`}
        data-rp-label={n.body.slice(0, 60)}
      >
        <StickyNote
          size={ICON_SIZE}
          className={ICON_CLASS}
          style={{ color: COLOR.note, marginBlockStart: ICON_LINE_OFFSET }}
        />
        <div className="min-w-0 flex-1">
          {editing ? (
            <Textarea
              value={draft}
              autoFocus
              rows={2}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onEditNote?.(n.id, draft.trim());
                  setEditing(false);
                }
                if (e.key === "Escape") setEditing(false);
              }}
            />
          ) : (
            <p className="whitespace-pre-wrap break-words">{n.body}</p>
          )}
          <span className="opacity-70">
            {relTime(n.createdAt)}
            {n.updatedAt !== n.createdAt ? " · edited" : ""}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100">
          <button
            type="button"
            title={n.pinned ? "Unpin" : "Pin"}
            onClick={() => onPinToggle?.(n.id)}
            className="flex h-5 w-5 items-center justify-center rounded hover:bg-foreground/10"
          >
            <Pin size={12} className={n.pinned ? "text-primary" : "opacity-70"} />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="flex h-5 w-5 items-center justify-center rounded hover:bg-foreground/10">
                <MoreHorizontal size={12} className="opacity-70" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => {
                  setDraft(n.body);
                  setEditing(true);
                }}
              >
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => onDeleteNote?.(n.id)}
              >
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    );
  }

  if (event.kind === "email") {
    const e = event.email;
    const sent = e.direction === "sent";
    const Icon = sent ? Send : Mail;
    const color = sent ? COLOR.sent : COLOR.received;
    return (
      <button
        type="button"
        onClick={() => onOpenThread?.(e.threadId, e.messageId, e.accountId)}
        className="comp-person-timeline__row comp-person-timeline__row--email group flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-foreground/[0.03]"
        data-rp-type="people.timeline"
        data-rp-id={`email:${e.accountId}:${e.messageId}`}
        data-rp-label={e.subject}
      >
        <Icon
          size={ICON_SIZE}
          className={ICON_CLASS}
          style={{ color, marginBlockStart: ICON_LINE_OFFSET }}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate">
            <span className="opacity-70">{sent ? "Sent: " : "Received: "}</span>
            {e.subject}
          </p>
          <span className="opacity-70">{relTime(e.date)}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2 self-center">
          {!sent &&
            (e.replied ? (
              <span
                className="comp-person-timeline__replied inline-flex items-center gap-1"
                style={{ color: COLOR.sent }}
                title="You replied to this"
              >
                <Reply size={12} />
                Replied
              </span>
            ) : (
              <span
                className="comp-person-timeline__awaiting inline-flex h-2 w-2 rounded-full"
                style={{ backgroundColor: COLOR.note }}
                title="No reply yet"
              />
            ))}
          <span className="opacity-0 group-hover:opacity-70">thread →</span>
        </div>
      </button>
    );
  }

  return (
    <div
      className="comp-person-timeline__row comp-person-timeline__row--source flex items-start gap-2.5 px-2 py-1.5"
      data-rp-type="people.timeline"
      data-rp-id={`source:${event.link.key}`}
      data-rp-label={event.link.resourceLabel}
    >
      <History
        size={ICON_SIZE}
        className={ICON_CLASS}
        style={{ color: COLOR.log, marginBlockStart: ICON_LINE_OFFSET }}
      />
      <p className="min-w-0 flex-1 truncate opacity-90">
        Imported from {event.link.resourceLabel}
        <span className="opacity-70"> · {relTime(event.link.syncedAt)}</span>
      </p>
    </div>
  );
}
