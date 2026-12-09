import { describe, it, expect } from "vitest";
import { buildTimeline, dayLabel, type EmailEvent } from "../timeline.js";
import { emptyPerson } from "../../types.js";

const person = {
  ...emptyPerson(),
  id: "p1",
  notes: [
    { id: "n1", body: "pinned", createdAt: 100, updatedAt: 100, pinned: true },
    { id: "n2", body: "recent", createdAt: 300, updatedAt: 300 },
  ],
  sources: [
    {
      key: "csv:1:1",
      type: "csv",
      resourceLabel: "clients.csv",
      resourceId: "1",
      externalId: "1",
      email: null,
      snapshot: {},
      syncedAt: 200,
    },
  ],
};
const email: EmailEvent = {
  messageId: 9,
  threadId: 4,
  accountId: 1,
  direction: "received",
  subject: "Re: quote",
  snippet: "…",
  date: 250,
  counterpartAddress: "a@b.c",
};

describe("buildTimeline", () => {
  it("merges notes+sources+emails sorted desc, pinned extracted", () => {
    const t = buildTimeline(person, [email]);
    expect(t.pinned.map((e) => e.kind)).toEqual(["note"]);
    expect(t.events.map((e) => e.at)).toEqual([300, 250, 200]);
    expect(t.events.map((e) => e.kind)).toEqual(["note", "email", "source"]);
  });
  it("empty person yields empty timeline", () => {
    const t = buildTimeline(emptyPerson(), []);
    expect(t.events).toEqual([]);
    expect(t.pinned).toEqual([]);
  });
});

describe("dayLabel", () => {
  it("labels today and yesterday", () => {
    const now = Date.now();
    expect(dayLabel(now, now)).toBe("Today");
    expect(dayLabel(now - 86400000, now)).toBe("Yesterday");
  });
});
