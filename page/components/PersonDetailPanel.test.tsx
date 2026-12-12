// @vitest-environment jsdom
import { act, useRef } from "react";
import { expect, it, vi } from "vitest";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { mount } from "../mount.js";
import type { Person } from "../types.js";

/** The other Applets' methods as the page reaches them: through People's own `callSource`. */
function viaCallSource(sources: Record<string, (params: unknown) => unknown>) {
  return {
    "@rightplace/people.callSource": async ({ method, params }: { method: string; params: unknown }) => sources[method](params),
  };
}


// SmartTable reports focus on the first click and deduplicates a second click
// on the same cell. The actual cell exposes its row key on the DOM element.
vi.mock("@rightplace/smart-table", () => ({
  SmartTable: ({ data, onActiveCellChange }: {
    data: Person[];
    onActiveCellChange?: (info: { rowKey: string }) => void;
  }) => {
    const focused = useRef<string | null>(null);
    return (
      <table><tbody>
        {data.map((person) => (
          <tr key={person.id}>
            <td data-row-key={person.id} onClick={() => {
              if (focused.current === person.id) return;
              focused.current = person.id;
              onActiveCellChange?.({ rowKey: person.id });
            }}>
              {person.name}
            </td>
          </tr>
        ))}
      </tbody></table>
    );
  },
}));

const photo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHRsAAAAASUVORK5CYII=";
const note = { id: "note-a", body: "Met at the studio.", createdAt: 10, updatedAt: 10 };
const task = { id: "task-a", title: "Send an update", due: null, done: false, doneAt: null, createdAt: 10, updatedAt: 10 };

async function openApplet(container: HTMLDivElement, { readOnly = false } = {}) {
  const data: Record<string, string> = {
    people: JSON.stringify([
      {
        id: "person-a",
        name: "Avery Lee",
        avatarUrl: photo,
        primaryEmail: "avery@example.invalid",
        emails: ["alternate@example.invalid"],
        phone: "+1 555 0100",
        company: "Studio",
        roles: ["Designer"],
        tags: ["Partner"],
        notes: [note],
        tasks: [task],
        doNotTrack: true,
      },
      { id: "person-b", name: "Casey Park" },
    ]),
    lists: JSON.stringify([{ id: "list-a", name: "Clients", memberIds: ["person-a"] }]),
  };
  const compareAndSet = vi.fn(async ({
    changes,
  }: { changes: { scopeKey: string; expectedValueJson: string | null; valueJson: string }[] }) => {
    if (changes.some(({ scopeKey, expectedValueJson }) => (data[scopeKey] ?? null) !== expectedValueJson)) return false;
    for (const { scopeKey, valueJson } of changes) data[scopeKey] = valueJson;
    return true;
  });
  const ctx = {
    methods: viaCallSource({
      "@rightplace/email.listAccounts": async () => [{ id: 1, email: "mailbox@example.invalid" }],
      "@rightplace/email.search": async () => [{
        id: 12,
        date: 21,
        subject: "Project update",
        from_address: "avery@example.invalid",
      }],
    }),
    sdk: {
      appletState: {
        get: async ({ scopeKey }: { scopeKey: string }) => data[scopeKey] ?? null,
        set: async () => {},
        ...(readOnly ? {} : {
          snapshot: async () => ({
            session: { accountUuid: "account-a", generation: 1 },
            values: { ...data },
          }),
          compareAndSet,
        }),
      },
    },
  } as unknown as AppletCtx;

  let applet: ReturnType<typeof mount> | undefined;
  await act(async () => { applet = mount(container, ctx); });
  return {
    data,
    compareAndSet,
    unmount: async () => { await act(async () => { await applet?.unmount(); }); },
  };
}

const click = (target: HTMLElement) => act(async () => target.click());

function changeInput(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function createContainer() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  const container = document.createElement("div");
  document.body.append(container);
  return container;
}

function disposeContainer(container: HTMLDivElement) {
  container.remove();
  document.getElementById("above-mask-layer")?.remove();
  vi.unstubAllGlobals();
}

it("opens one panel, edits from Details, and returns to the saved details without closing it", async () => {
  const container = createContainer();
  const applet = await openApplet(container);
  const personRow = (id: string) => container.querySelector<HTMLTableCellElement>(`td[data-row-key="${id}"]`)!;
  const panel = () => container.querySelector(".page-people__panel");
  const header = () => panel()?.querySelector(".comp-person-detail__header");
  const summary = () => panel()?.querySelector(".comp-person-details-summary");
  const form = () => panel()?.querySelector("form");
  const tab = (name: string) => panel()!.querySelector<HTMLButtonElement>(
    `[role="tablist"][aria-label] [data-value="${name}"]`,
  )!;
  const quickbar = () => panel()?.querySelector(".comp-person-detail__quickbar");
  const button = (label: string) => panel()!.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  const input = (placeholder: string) => form()!.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`)!;

  try {
    expect(container.querySelector(".comp-people-nav__primary")?.textContent).toContain("All people");
    expect(container.querySelector(".comp-people-nav__primary")?.textContent).not.toContain("Today");
    expect(panel()).toBeNull();

    await click(personRow("person-a"));
    expect(panel()?.className).toContain("bg-card");
    expect(header()?.querySelector("img")?.getAttribute("src")).toBe(photo);
    expect(header()?.textContent).toContain("Avery Lee");
    expect([...header()!.querySelectorAll("button")].map((action) => action.title))
      .toEqual(["Find in table", "Close details"]);
    expect([...panel()!.querySelectorAll(".comp-person-detail__tabs [role=tab]")].map((item) => item.textContent))
      .toEqual(["Details", "Activity"]);
    expect(tab("details").getAttribute("aria-selected")).toBe("true");
    expect(form()).toBeNull();
    const contactBar = quickbar();
    expect(contactBar?.textContent).toContain("avery@example.invalid");
    expect(contactBar?.textContent).toContain("+1 555 0100");

    await click(tab("activity"));
    const filters = panel()!.querySelector(".comp-person-timeline__filter")!;
    // Tasks sits in the same row as All and Notes (owner, 2026-11-25); no footer.
    expect([...filters.querySelectorAll("[role=tab]")].map((item) => item.textContent)).toEqual(["All2", "Notes1", "Tasks1"]);
    expect(panel()!.querySelector(".comp-person-detail__footer")).toBeNull();
    expect(panel()?.textContent).toContain("Project update");
    await click(filters.querySelector<HTMLButtonElement>('[data-value="notes"]')!);
    expect(panel()?.textContent).not.toContain("Project update");
    expect(quickbar()).toBe(contactBar);

    await click(filters.querySelector<HTMLButtonElement>('[data-value="tasks"]')!);
    expect(panel()?.textContent).toContain(task.title);
    expect(quickbar()).toBe(contactBar);
    await click(tab("details"));
    expect(quickbar()).toBe(contactBar);
    expect(summary()?.textContent).toContain("alternate@example.invalid");
    expect(summary()?.textContent).toContain("Studio");
    expect(summary()?.textContent).toContain("Designer");
    expect(summary()?.textContent).toContain("Partner");
    expect(summary()?.textContent).toContain(note.body);
    expect(form()).toBeNull();

    await click(button("Edit details"));
    const name = input("Jane Doe");
    expect(name.value).toBe("Avery Lee");
    changeInput(name, "Unsaved name");
    await click([...form()!.querySelectorAll("button")].find((action) => action.textContent === "Cancel")!);
    expect(form()).toBeNull();
    expect(header()?.textContent).toContain("Avery Lee");
    expect(applet.compareAndSet).not.toHaveBeenCalled();

    await click(button("Edit details"));
    changeInput(input("Jane Doe"), "Avery Kim");
    changeInput(input("RightPlace"), "Design Studio");
    await click(form()!.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    expect(applet.compareAndSet).toHaveBeenCalledTimes(1);
    expect(JSON.parse(applet.data.people)[0]).toMatchObject({
      id: "person-a",
      name: "Avery Kim",
      company: "Design Studio",
      avatarUrl: photo,
      notes: [note],
      tasks: [task],
      doNotTrack: true,
    });
    expect(JSON.parse(applet.data.lists)[0].memberIds).toEqual(["person-a"]);
    expect(form()).toBeNull();
    expect(summary()?.textContent).toContain("Design Studio");
    expect(header()?.textContent).toContain("Avery Kim");

    await click(button("Edit details"));
    changeInput(input("Jane Doe"), "Another unsaved name");
    await click(personRow("person-b"));
    expect(form()).toBeNull();
    expect(header()?.textContent).toContain("Casey Park");
    expect(header()?.querySelector("img")).toBeNull();
    expect(header()?.querySelector(".comp-person-detail__avatar")?.textContent).toBe("CP");

    await click(button("Close details"));
    expect(panel()).toBeNull();
    await click(personRow("person-b"));
    expect(header()?.textContent).toContain("Casey Park");
    expect(form()).toBeNull();
    expect(tab("details").getAttribute("aria-selected")).toBe("true");
  } finally {
    await applet.unmount();
    disposeContainer(container);
  }
});

it("opens the saved summary on a read-only host without exposing edit controls", async () => {
  const container = createContainer();
  const applet = await openApplet(container, { readOnly: true });
  try {
    await click(container.querySelector<HTMLTableCellElement>('td[data-row-key="person-a"]')!);
    const panel = container.querySelector(".page-people__panel")!;
    expect(panel.querySelector(".comp-person-details-summary")?.textContent).toContain(note.body);
    expect(panel.querySelector('button[aria-label="Edit details"]')).toBeNull();
    expect(panel.querySelector("form")).toBeNull();
  } finally {
    await applet.unmount();
    disposeContainer(container);
  }
});
