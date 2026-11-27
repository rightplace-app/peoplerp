import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listResources: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("../../sources/adapters.js", () => ({
  ADAPTERS: [
    {
      type: "wp-users",
      label: "WordPress users",
      icon: "Globe",
      listResources: mocks.listResources,
      fetch: mocks.fetch,
    },
  ],
}));

import { runSync } from "../syncEngine.js";

describe("People sync source selection recovery", () => {
  beforeEach(() => {
    mocks.listResources.mockReset();
    mocks.fetch.mockReset();
  });

  it("skips and reports selected resources that no longer exist", async () => {
    mocks.listResources.mockResolvedValue([
      { resourceId: "live", label: "WordPress · Live" },
    ]);
    mocks.fetch.mockResolvedValue([]);

    const result = await runSync({} as never, [], {
      selected: ["wp-users:gone", "wp-users:live"],
      lastSyncedAt: null,
    });

    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledWith(expect.anything(), "live");
    expect(result.staleSelections).toEqual(["wp-users:gone"]);
  });

  it("does not classify selections as stale when enumeration fails", async () => {
    mocks.listResources.mockRejectedValue(new Error("resource listing unavailable"));

    const result = await runSync({} as never, [], {
      selected: ["wp-users:keep"],
      lastSyncedAt: null,
    });

    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(result.staleSelections).toEqual([]);
  });
});
