// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { Modal } from "@rightplace/ui";
import { usePeopleDirectory } from "../hooks/usePeopleDirectory.js";
import { mount } from "../mount.js";

/** The other Applets' methods as the page reaches them: through People's own `callSource`. */
function viaCallSource(sources: Record<string, (params: unknown) => unknown>) {
  return {
    "@rightplace/people.callSource": async ({ method, params }: { method: string; params: unknown }) => sources[method](params),
  };
}


// The settings mount must not render the directory grid.
vi.mock("@rightplace/smart-table", () => ({ SmartTable: () => { throw new Error("Unexpected grid mount"); } }));

it("renders separate settings sections and makes their changes visible to a mounted directory", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const values: Record<string, string | null> = {
    people: JSON.stringify([{ id: "p1", name: "Avery" }]),
    lists: null,
    syncConfig: JSON.stringify({ selected: [], lastSyncedAt: null }),
    vocab: null,
    dupDismissed: null,
    settingsCategory: null,
  };
  const session = { accountUuid: "account-a", generation: 1 };
  const appletState = {
    get: async ({ scopeKey }: { scopeKey: string }) => values[scopeKey] ?? null,
    set: async ({ scopeKey, valueJson }: { scopeKey: string; valueJson: string }) => {
      values[scopeKey] = valueJson;
    },
    snapshot: async () => ({ session, values: { ...values } }),
    compareAndSet: vi.fn(async ({ changes }: { changes: { scopeKey: string; expectedValueJson: string | null; valueJson: string }[] }) => {
      if (changes.some(({ scopeKey, expectedValueJson }) => values[scopeKey] !== expectedValueJson)) return false;
      for (const { scopeKey, valueJson } of changes) values[scopeKey] = valueJson;
      return true;
    }),
  };
  const listContacts = vi.fn(async () => [
    { id: 12, accountId: 7, email: "blair@example.test", name: "Blair" },
  ]);
  const settingsCtx = {
    sdk: { appletState },
    methods: viaCallSource({
      "@rightplace/email.listAccounts": async () => [{ id: 7, email: "account@example.test" }],
      "@rightplace/email.listContacts": listContacts,
    }),
  } as unknown as AppletCtx;
  const directoryCtx = { sdk: { appletState } } as unknown as AppletCtx;
  function DirectoryProbe() {
    const { snapshot } = usePeopleDirectory(directoryCtx);
    return (
      <output data-people={snapshot?.people.map((person) => person.name).join(", ")}>
        {snapshot?.vocab.roles.map((role) => role.name).join(", ")}
      </output>
    );
  }

  const outer = document.createElement("div");
  const browse = document.createElement("div");
  document.body.append(outer, browse);
  const outerRoot = createRoot(outer);
  const browseRoot = createRoot(browse);
  const closeOuter = vi.fn();
  let settings: ReturnType<typeof mount> | undefined;

  const button = (label: string, owner: ParentNode = document) => {
    const target = [...owner.querySelectorAll("button")].find((element) => element.textContent?.trim() === label);
    if (!target) throw new Error(`Missing button: ${label}`);
    return target;
  };
  try {
    const originalPeople = values.people;
    await act(async () => {
      outerRoot.render(
        <Modal open onClose={closeOuter} aria-label="Applet Settings">
          <div id="people-settings-mount" />
        </Modal>,
      );
      browseRoot.render(<DirectoryProbe />);
    });
    const container = document.querySelector<HTMLElement>("#people-settings-mount")!;
    const openSection = async (tabPath: string) => {
      await act(async () => { await settings?.unmount(); });
      await act(async () => { settings = mount(container, { ...settingsCtx, tabPath }); });
    };
    await openSection("sync");
    expect(container.textContent).toContain("Sync sources");
    expect(container.querySelector(".comp-people-settings__categories")).toBeNull();
    expect(container.querySelector(".comp-people-nav")).toBeNull();
    expect(appletState.compareAndSet).not.toHaveBeenCalled();
    expect(listContacts).not.toHaveBeenCalled();

    await openSection("roles-tags");
    expect(container.querySelector(".comp-people-settings__categories")).toBeNull();
    expect(container.textContent).not.toContain("Sync sources");
    await act(async () => { button("Add role", container).click(); });
    const modal = document.querySelector<HTMLElement>('[role="dialog"][aria-label="Add role"]')!;
    expect(modal).toBeTruthy();
    act(() => { modal.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(closeOuter).not.toHaveBeenCalled();
    expect(document.contains(modal)).toBe(false);

    await act(async () => { button("Add role", container).click(); });
    const input = document.querySelector<HTMLInputElement>('[role="dialog"][aria-label="Add role"] input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Partner");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { button("Add role", input.closest("[role=dialog]")!).click(); });
    expect(browse.textContent).toBe("Partner");

    expect(appletState.compareAndSet).toHaveBeenCalledTimes(1);
    expect(values.people).toBe(originalPeople);
    expect(values.settingsCategory).toBeNull();
    await openSection("roles-tags");
    expect(container.querySelector<HTMLInputElement>('input[value="Partner"]')).toBeTruthy();

    await openSection("sync");
    await act(async () => { button("Email", container).click(); });
    await act(async () => { container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click(); });
    await act(async () => { button("Save & sync", container).click(); });
    expect(JSON.parse(values.syncConfig!)).toMatchObject({ selected: ["email:7"], lastSyncedAt: expect.any(Number) });
    expect(browse.querySelector("output")?.dataset.people).toBe("Avery, Blair");
    expect(browse.textContent).toBe("Partner");

    values.settingsCategory = "roles-tags";
    await openSection("settings");
    expect(container.querySelector(".comp-people-settings__categories")).toBeTruthy();
    expect(container.querySelector<HTMLInputElement>('input[value="Partner"]')).toBeTruthy();
  } finally {
    await act(async () => {
      await settings?.unmount();
      outerRoot.unmount();
      browseRoot.unmount();
    });
    outer.remove();
    browse.remove();
    vi.unstubAllGlobals();
  }
});
