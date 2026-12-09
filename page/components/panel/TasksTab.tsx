// Tasks tab: single "next step" + open/done follow-ups with due dates.
// Anti-bloat: no subtasks, no assignees, no recurrence — date nudges only.

import { useState } from "react";
import { Plus, MoreHorizontal, RotateCcw } from "lucide-react";
import {
  Button,
  Input,
  useToast,
  useConfirm,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@rightplace/ui";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import type { Person, Task } from "../../types.js";
import { openTasks, taskStatus, formatTaskDue, formatTaskTime } from "../../lib/tasks.js";
import DatePopover from "../DatePopover.js";
import AddTaskModal from "./AddTaskModal.js";

export interface TasksTabProps {
  ctx: AppletCtx;
  person: Person;
  onTasksChange: (personId: string, tasks: Task[]) => Promise<void>;
  onNextStepChange: (personId: string, nextStep: string | null) => Promise<void>;
  onNoteAppend: (personId: string, body: string) => Promise<void>;
}

const log = (ctx: AppletCtx, title: string, severity = "info") =>
  void ctx.events.emit("activity.log", { title, severity }).catch(() => {});

function dueLabel(t: Task): { text: string; cls: string } {
  const s = taskStatus(t);
  const full = formatTaskDue(t);
  const time = formatTaskTime(t);
  if (s === "overdue") return { text: `Overdue · ${full}`, cls: "text-destructive" };
  if (s === "today") return { text: time ? `Due today · ${time}` : "Due today", cls: "text-primary" };
  if (s === "upcoming") return { text: `Due ${full}`, cls: "opacity-70" };
  return { text: "", cls: "opacity-70" };
}

export default function TasksTab({ ctx, person, onTasksChange, onNextStepChange, onNoteAppend }: TasksTabProps) {
  const toast = useToast();
  const confirm = useConfirm();
  const [addOpen, setAddOpen] = useState(false);
  const [editingStep, setEditingStep] = useState(false);
  const [stepDraft, setStepDraft] = useState("");
  const [rowDateFor, setRowDateFor] = useState<string | null>(null);

  const name = person.name || "person";
  const open = openTasks(person);
  const done = person.tasks.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));

  const save = (tasks: Task[], activity: string, severity?: string) => {
    void onTasksChange(person.id, tasks);
    log(ctx, activity, severity);
  };

  const handleAdd = (t: string, due: number | null, dueHasTime: boolean) => {
    const now = Date.now();
    save(
      [
        ...person.tasks,
        { id: crypto.randomUUID ? crypto.randomUUID() : `t_${now}`, title: t, due, dueHasTime, done: false, doneAt: null, createdAt: now, updatedAt: now },
      ],
      `Added follow-up for ${name}`,
    );
    toast({ title: "Follow-up added", severity: "success" });
  };

  const toggleDone = (task: Task) => {
    const nowDone = !task.done;
    save(
      person.tasks.map((t) =>
        t.id === task.id ? { ...t, done: nowDone, doneAt: nowDone ? Date.now() : null, updatedAt: Date.now() } : t,
      ),
      nowDone ? `Completed follow-up for ${name}: ${task.title}` : `Reopened follow-up for ${name}`,
      nowDone ? "success" : "info",
    );
    if (nowDone) {
      void onNoteAppend(person.id, `✓ ${task.title}`);
      toast({ title: "Marked done", severity: "success" });
    }
  };

  const removeTask = async (task: Task) => {
    const ok = await confirm({ title: "Delete follow-up", description: task.title, variant: "danger" });
    if (!ok) return;
    save(person.tasks.filter((t) => t.id !== task.id), `Deleted follow-up for ${name}`, "warning");
  };

  const setTaskDue = (taskId: string, ms: number | null) =>
    save(
      // The quick reschedule popover is date-only — drop any time-of-day.
      person.tasks.map((t) => (t.id === taskId ? { ...t, due: ms, dueHasTime: false, updatedAt: Date.now() } : t)),
      `Rescheduled follow-up for ${name}`,
    );

  const commitStep = () => {
    const v = stepDraft.trim() || null;
    void onNextStepChange(person.id, v);
    log(ctx, `Set next step for ${name}`);
    setEditingStep(false);
  };

  return (
    <div className="comp-person-tasks flex h-full min-h-0 flex-col overflow-y-auto p-3">
      {/* Next step */}
      <div className="comp-person-tasks__next mb-3 rounded-md bg-primary/5 px-3 py-2">
        <div className="font-medium opacity-70">Next step</div>
        {editingStep ? (
          <Input
            value={stepDraft}
            autoFocus
            onChange={(e) => setStepDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitStep();
              if (e.key === "Escape") setEditingStep(false);
            }}
            onBlur={commitStep}
          />
        ) : (
          <button
            type="button"
            className="w-full text-left"
            onClick={() => {
              setStepDraft(person.nextStep ?? "");
              setEditingStep(true);
            }}
          >
            {person.nextStep || <span className="opacity-70">Set the next step…</span>}
          </button>
        )}
      </div>

      {/* Add follow-up (opens a modal — title + optional date & time) */}
      <div className="comp-person-tasks__add mb-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setAddOpen(true)}
          className="comp-person-tasks__add-btn w-full justify-center gap-1.5"
        >
          <Plus size={14} />
          Add follow-up
        </Button>
      </div>

      {/* Open */}
      {open.length > 0 && <div className="mb-1 font-medium opacity-70">Open</div>}
      <div className="space-y-0.5">
        {open.map((t) => {
          const d = dueLabel(t);
          return (
            <div
              key={t.id}
              className="comp-person-tasks__row group relative flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-foreground/[0.03]"
              data-rp-type="people.task"
              data-rp-id={t.id}
              data-rp-label={t.title}
            >
              <input
                type="checkbox"
                checked={false}
                onChange={() => toggleDone(t)}
                className="h-3.5 w-3.5 shrink-0 rounded border-border accent-primary"
              />
              <span className="min-w-0 flex-1 truncate">{t.title}</span>
              <span className={`shrink-0 ${d.cls}`}>{d.text}</span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded opacity-0 hover:bg-foreground/10 group-hover:opacity-100"
                  >
                    <MoreHorizontal size={12} className="opacity-70" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setRowDateFor(t.id)}>Change date</DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => void removeTask(t)}
                  >
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              {rowDateFor === t.id && (
                <DatePopover
                  value={t.due}
                  onChange={(ms) => setTaskDue(t.id, ms)}
                  onClose={() => setRowDateFor(null)}
                  align="right"
                />
              )}
            </div>
          );
        })}
      </div>
      {open.length === 0 && <p className="px-2 py-1 opacity-70">No open follow-ups.</p>}

      {/* Done */}
      {done.length > 0 && (
        <>
          <div className="mb-1 mt-3 font-medium opacity-70">Done</div>
          {done.map((t) => (
            <div
              key={t.id}
              className="flex items-center gap-2 rounded-md px-2 py-1.5"
              data-rp-type="people.task"
              data-rp-id={t.id}
              data-rp-label={t.title}
            >
              <input
                type="checkbox"
                checked
                readOnly
                className="h-3.5 w-3.5 shrink-0 rounded border-border accent-primary"
              />
              <span className="min-w-0 flex-1 truncate line-through opacity-70">{t.title}</span>
              <button
                type="button"
                title="Reopen"
                onClick={() => toggleDone(t)}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-foreground/10"
              >
                <RotateCcw size={11} className="opacity-70" />
              </button>
            </div>
          ))}
        </>
      )}

      {addOpen && (
        <AddTaskModal name={name} onClose={() => setAddOpen(false)} onAdd={handleAdd} />
      )}
    </div>
  );
}
