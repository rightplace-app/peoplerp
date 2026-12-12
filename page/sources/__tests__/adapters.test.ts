import { describe, expect, it, vi } from "vitest";

vi.mock("@rightplace/applet-host-compat/host-invoke", () => ({
  hostInvoke: vi.fn(),
}));

import { emailAdapter } from "../adapters.js";

describe("People source adapters", () => {
  it("paginates email contacts within the canonical 200-row limit", async () => {
    const firstPage = Array.from({ length: 200 }, (_, id) => ({
      id: id + 1,
      accountId: 7,
      email: `person-${id + 1}@example.test`,
      name: null,
    }));
    const secondPage = [
      { id: 201, accountId: 7, email: "person-201@example.test", name: "Last Person" },
    ];
    const listContacts = vi
      .fn()
      .mockResolvedValueOnce(firstPage)
      .mockResolvedValueOnce(secondPage);
    const callSource = vi.fn(({ method, params }: { method: string; params: unknown }) => {
      expect(method).toBe("@rightplace/email.listContacts");
      return listContacts(params);
    });
    const ctx = {
      methods: { "@rightplace/people.callSource": callSource },
    } as never;

    const records = await emailAdapter.fetch(ctx, "7");

    expect(records).toHaveLength(201);
    expect(listContacts).toHaveBeenNthCalledWith(1, {
      accountId: 7,
      limit: 200,
      offset: 0,
    });
    expect(listContacts).toHaveBeenNthCalledWith(2, {
      accountId: 7,
      limit: 200,
      offset: 200,
    });
  });
});
