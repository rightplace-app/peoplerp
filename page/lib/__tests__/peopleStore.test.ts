import { describe, expect, it, vi } from "vitest";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { compareAndSetPeopleStore, loadPeopleStoreSnapshot } from "../peopleStore.js";

const legacyValues = {
  people: JSON.stringify([{ id: "person-a", name: "Avery" }]),
  lists: JSON.stringify([{ id: "list-a", name: "Clients", memberIds: ["person-a"] }]),
  syncConfig: JSON.stringify({ selected: ["email:resource-a"], lastSyncedAt: 42 }),
  vocab: JSON.stringify({ roles: [{ name: "Client", color: "#123456" }], tags: [] }),
  dupDismissed: JSON.stringify(["person-a:person-b"]),
};

function makeCtx(state: Record<string, unknown>): AppletCtx {
  return { sdk: { appletState: state } } as unknown as AppletCtx;
}

describe("People account directory state", () => {
  it("reads the existing keys with empty placement dimensions and preserves their IDs", async () => {
    const snapshot = vi.fn(async () => ({
      session: { accountUuid: "account-a", generation: 7 },
      values: legacyValues,
    }));
    const ctx = makeCtx({ snapshot, compareAndSet: vi.fn(async () => true) });

    const loaded = await loadPeopleStoreSnapshot(ctx);

    expect(snapshot).toHaveBeenCalledWith({
      placeId: "",
      paneId: "",
      tabId: "",
      resourceId: "",
      projectId: "",
      scopeKeys: ["people", "lists", "syncConfig", "vocab", "dupDismissed"],
    });
    expect(loaded.session).toEqual({ accountUuid: "account-a", generation: 7 });
    expect(loaded.readOnly).toBe(false);
    expect(loaded.people.map(({ id }) => id)).toEqual(["person-a"]);
    expect(loaded.lists[0]).toMatchObject({ id: "list-a", memberIds: ["person-a"] });
    expect(loaded.syncConfig.selected).toEqual(["email:resource-a"]);
    expect(loaded.dismissedPairs.has("person-a:person-b")).toBe(true);
  });

  it("conditionally writes only the requested shared key and retains untouched legacy bytes", async () => {
    const compareAndSet = vi.fn(async () => true);
    const ctx = makeCtx({
      snapshot: async () => ({
        session: { accountUuid: "account-a", generation: 7 },
        values: legacyValues,
      }),
      compareAndSet,
    });
    const loaded = await loadPeopleStoreSnapshot(ctx);
    const nextLists = loaded.lists.map((list) => ({ ...list, name: "Partners" }));

    const committed = await compareAndSetPeopleStore(ctx, loaded, { lists: nextLists });

    expect(compareAndSet).toHaveBeenCalledWith({
      placeId: "",
      paneId: "",
      tabId: "",
      resourceId: "",
      projectId: "",
      session: { accountUuid: "account-a", generation: 7 },
      changes: [{
        scopeKey: "lists",
        expectedValueJson: legacyValues.lists,
        valueJson: JSON.stringify(nextLists),
      }],
    });
    expect(committed?.raw.people).toBe(legacyValues.people);
    expect(committed?.raw.syncConfig).toBe(legacyValues.syncConfig);
    expect(committed?.lists[0].name).toBe("Partners");
  });

  it("leaves the loaded snapshot intact after a stale compare-and-set", async () => {
    const compareAndSet = vi.fn(async () => false);
    const ctx = makeCtx({
      snapshot: async () => ({
        session: { accountUuid: "account-a", generation: 7 },
        values: legacyValues,
      }),
      compareAndSet,
    });
    const loaded = await loadPeopleStoreSnapshot(ctx);
    const nextPeople = loaded.people.map((person) => ({ ...person, name: "Unsaved draft" }));

    const committed = await compareAndSetPeopleStore(ctx, loaded, { people: nextPeople });

    expect(committed).toBeNull();
    expect(loaded.people[0].name).toBe("Avery");
    expect(loaded.raw.people).toBe(legacyValues.people);
  });

  it("keeps an older host readable but read-only when conditional state APIs are absent", async () => {
    const get = vi.fn(async ({ scopeKey }: { scopeKey: string }) =>
      legacyValues[scopeKey as keyof typeof legacyValues] ?? null,
    );
    const ctx = makeCtx({ get });

    const loaded = await loadPeopleStoreSnapshot(ctx);

    expect(get).toHaveBeenCalledTimes(5);
    expect(get).toHaveBeenCalledWith(expect.objectContaining({
      placeId: "",
      resourceId: "",
      projectId: "",
    }));
    expect(loaded.readOnly).toBe(true);
    expect(loaded.people.map(({ id }) => id)).toEqual(["person-a"]);
  });

  it("rejects malformed directory bytes without replacing them with an empty directory", async () => {
    const ctx = makeCtx({
      snapshot: async () => ({
        session: { accountUuid: "account-a", generation: 7 },
        values: { ...legacyValues, people: "not-json" },
      }),
    });

    await expect(loadPeopleStoreSnapshot(ctx)).rejects.toThrow("Saved People data for people is malformed");
  });
});
