// Pure task/date helpers. Date math is local-midnight only — no library.

import type { Person, Task } from "../types.js";

export function startOfToday(now: number = Date.now()): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function localMidnight(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export type TaskStatus = "overdue" | "today" | "upcoming" | "none";

export function taskStatus(t: Task, now: number = Date.now()): TaskStatus {
  if (t.due == null) return "none";
  const today = startOfToday(now);
  const dueDay = localMidnight(t.due); // day-granularity — a time-of-day still counts as that day
  if (dueDay < today) return "overdue";
  if (dueDay === today) return "today";
  return "upcoming";
}

/** "Jun 28" or "Jun 28 · 3:00 PM" (when the task carries a time). */
export function formatTaskDue(t: Task): string {
  if (t.due == null) return "";
  const d = new Date(t.due);
  const date = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  if (!t.dueHasTime) return date;
  return `${date} · ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}

/** Just the time portion, e.g. "3:00 PM" (empty when the task has no time). */
export function formatTaskTime(t: Task): string {
  if (t.due == null || !t.dueHasTime) return "";
  return new Date(t.due).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

const ORDER: Record<TaskStatus, number> = { overdue: 0, today: 1, upcoming: 2, none: 3 };

export function openTasks(p: Person, now: number = Date.now()): Task[] {
  return p.tasks
    .filter((t) => !t.done)
    .sort((a, b) => {
      const sa = taskStatus(a, now);
      const sb = taskStatus(b, now);
      if (sa !== sb) return ORDER[sa] - ORDER[sb];
      return (a.due ?? Infinity) - (b.due ?? Infinity) || a.createdAt - b.createdAt;
    });
}
