import { describe, it, expect } from "vitest";
import { startOfToday, localMidnight, openTasks, taskStatus } from "../tasks.js";
import { emptyPerson, type Task } from "../../types.js";

const mk = (over: Partial<Task>): Task => ({
  id: Math.random().toString(36).slice(2),
  title: "t",
  due: null,
  done: false,
  doneAt: null,
  createdAt: 1,
  updatedAt: 1,
  ...over,
});
const today = startOfToday();

describe("date helpers", () => {
  it("localMidnight normalizes any ms in a day to that day's midnight", () => {
    expect(localMidnight(today + 5 * 3600000)).toBe(today);
  });
});

describe("openTasks ordering", () => {
  it("sorts overdue → soonest due → no-date; excludes done", () => {
    const p = {
      ...emptyPerson(),
      id: "p",
      tasks: [
        mk({ id: "nodate" }),
        mk({ id: "future", due: today + 5 * 86400000 }),
        mk({ id: "overdue", due: today - 86400000 }),
        mk({ id: "done", done: true, doneAt: 1 }),
        mk({ id: "today", due: today }),
      ],
    };
    expect(openTasks(p).map((t) => t.id)).toEqual(["overdue", "today", "future", "nodate"]);
  });
});

describe("taskStatus", () => {
  it("classifies overdue/today/upcoming/none", () => {
    expect(taskStatus(mk({ due: today - 1 }))).toBe("overdue");
    expect(taskStatus(mk({ due: today }))).toBe("today");
    expect(taskStatus(mk({ due: today + 86400000 }))).toBe("upcoming");
    expect(taskStatus(mk({ due: null }))).toBe("none");
  });
  it("keeps a due with a time-of-day on its own day (day-granularity)", () => {
    // 3pm today must still be "today", not "upcoming".
    expect(taskStatus(mk({ due: today + 15 * 3600000, dueHasTime: true }))).toBe("today");
    // 9am tomorrow is "upcoming".
    expect(taskStatus(mk({ due: today + 86400000 + 9 * 3600000, dueHasTime: true }))).toBe("upcoming");
  });
});
