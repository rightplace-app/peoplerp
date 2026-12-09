// Add-follow-up modal for the Tasks tab. A title, an optional due date, and an
// optional time-of-day. Combines the date + time into the task's `due` ms and
// flags `dueHasTime` when a time was chosen.

import { useState } from "react";
import { createPortal } from "react-dom";
import { X, Check, CalendarPlus, Calendar } from "lucide-react";
import { Button, Input, Label } from "@rightplace/ui";
import { startOfToday } from "../../lib/tasks.js";
import DatePopover from "../DatePopover.js";

export interface AddTaskModalProps {
  /** Person's display name (for the header). */
  name: string;
  onClose: () => void;
  onAdd: (title: string, due: number | null, dueHasTime: boolean) => void;
}

export default function AddTaskModal({ name, onClose, onAdd }: AddTaskModalProps) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState<number | null>(null); // local-midnight date
  const [time, setTime] = useState(""); // "HH:MM" or ""
  const [dateOpen, setDateOpen] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    let dueMs = due;
    let hasTime = false;
    if (time) {
      const [hh, mm] = time.split(":").map(Number);
      if (Number.isFinite(hh) && Number.isFinite(mm)) {
        dueMs = (due ?? startOfToday()) + (hh * 60 + mm) * 60000;
        hasTime = true;
      }
    }
    onAdd(t, dueMs, hasTime);
    onClose();
  };

  return createPortal(
    <div className="comp-add-task fixed inset-0 z-[100] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div
        className="relative w-full max-w-[420px] rounded-xl border border-border/40 bg-background shadow-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/10">
              <CalendarPlus size={15} className="text-primary" />
            </div>
            <h2 className="font-semibold tracking-tight">Add follow-up</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-foreground/5"
          >
            <X size={14} className="opacity-70" />
          </button>
        </div>

        <form onSubmit={submit} className="flex flex-col">
          <div className="space-y-4 px-5 pb-1">
            <div className="space-y-1.5">
              <Label>Follow-up</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={`Follow up with ${name.split(" ")[0] || "them"}…`}
                autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label>Date</Label>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setDateOpen((o) => !o)}
                    className={`flex h-9 w-full items-center gap-1.5 rounded-md border border-border px-2.5 text-left ${
                      due != null ? "text-primary" : "opacity-70"
                    }`}
                  >
                    <Calendar size={14} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">
                      {due != null
                        ? new Date(due).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
                        : "No date"}
                    </span>
                    {due != null && (
                      <X
                        size={12}
                        className="shrink-0 opacity-70"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDue(null);
                        }}
                      />
                    )}
                  </button>
                  {dateOpen && (
                    <DatePopover value={due} onChange={setDue} onClose={() => setDateOpen(false)} align="left" />
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Time</Label>
                <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-9" />
              </div>
            </div>
            <p className="comp-add-task__hint opacity-70">
              A time is optional. Without a date this is just a reminder with no due date.
            </p>
          </div>

          <div className="flex gap-2 px-5 py-4">
            <Button type="button" variant="outline" size="lg" onClick={onClose} className="flex-1">
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={!title.trim()} className="flex-1">
              <Check size={14} />
              Add follow-up
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
