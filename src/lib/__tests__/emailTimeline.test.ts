import { describe, it, expect } from "vitest";
import { matchDirection, mapSearchRow, dedupeEvents, ftsPhrase, deriveReplied } from "../emailTimeline.js";
import type { EmailEvent } from "../timeline.js";

const ev = (o: Partial<EmailEvent> & Pick<EmailEvent, "messageId" | "direction" | "date">): EmailEvent => ({
  threadId: 1,
  accountId: 1,
  subject: "s",
  snippet: "",
  counterpartAddress: "x@y.co",
  ...o,
});

describe("deriveReplied", () => {
  it("marks a received email replied when a later sent message shares the thread", () => {
    const events = [
      ev({ messageId: 2, direction: "sent", date: 200, threadId: 7 }),
      ev({ messageId: 1, direction: "received", date: 100, threadId: 7 }),
    ];
    deriveReplied(events);
    expect(events.find((e) => e.messageId === 1)?.replied).toBe(true);
  });
  it("leaves received unmarked when the only sent message is earlier", () => {
    const events = [
      ev({ messageId: 1, direction: "received", date: 300, threadId: 7 }),
      ev({ messageId: 2, direction: "sent", date: 100, threadId: 7 }),
    ];
    deriveReplied(events);
    expect(events.find((e) => e.messageId === 1)?.replied).toBe(false);
  });
  it("does not cross threads and leaves threadless received undefined", () => {
    const events = [
      ev({ messageId: 1, direction: "received", date: 100, threadId: 7 }),
      ev({ messageId: 2, direction: "sent", date: 200, threadId: 8 }),
      ev({ messageId: 3, direction: "received", date: 100, threadId: null }),
    ];
    deriveReplied(events);
    expect(events.find((e) => e.messageId === 1)?.replied).toBe(false);
    expect(events.find((e) => e.messageId === 3)?.replied).toBeUndefined();
  });
});

describe("ftsPhrase", () => {
  it("double-quotes an address so FTS5 MATCH doesn't choke on @ and .", () => {
    expect(ftsPhrase("jane@acme.com")).toBe('"jane@acme.com"');
  });
  it("escapes inner double quotes per FTS5 rules", () => {
    expect(ftsPhrase('od"d@x.co')).toBe('"od""d@x.co"');
  });
});

const addrs = new Set(["jane@acme.com", "j@alt.co"]);

describe("matchDirection", () => {
  it("received when person is the sender", () => {
    expect(matchDirection({ from_address: "Jane@Acme.com", to_addresses: '["me@x.co"]' }, addrs)).toEqual({
      direction: "received",
      counterpart: "jane@acme.com",
    });
  });
  it("sent when person is in to/cc", () => {
    expect(matchDirection({ from_address: "me@x.co", to_addresses: '["j@alt.co"]' }, addrs)).toEqual({
      direction: "sent",
      counterpart: "j@alt.co",
    });
    expect(
      matchDirection({ from_address: "me@x.co", to_addresses: "[]", cc_addresses: '["jane@acme.com"]' }, addrs),
    ).toEqual({ direction: "sent", counterpart: "jane@acme.com" });
  });
  it("null when the address only appears in body (FTS false positive)", () => {
    expect(matchDirection({ from_address: "me@x.co", to_addresses: '["other@y.z"]' }, addrs)).toBeNull();
  });
  it("tolerates non-JSON address strings via substring fallback", () => {
    expect(matchDirection({ from_address: "me@x.co", to_addresses: "jane@acme.com, bob@c.d" }, addrs)).toEqual({
      direction: "sent",
      counterpart: "jane@acme.com",
    });
  });
});

describe("mapSearchRow + dedupeEvents", () => {
  it("maps snake_case rows and dedupes by messageId", () => {
    const row = {
      id: 7,
      thread_id: 3,
      subject: "Hi",
      snippet: "s",
      date: "2026-06-28T10:00:00Z",
      from_address: "jane@acme.com",
      to_addresses: "[]",
    };
    const ev = mapSearchRow(row, 1, addrs);
    expect(ev?.messageId).toBe(7);
    expect(ev?.direction).toBe("received");
    expect(dedupeEvents([ev!, ev!])).toHaveLength(1);
  });
});
