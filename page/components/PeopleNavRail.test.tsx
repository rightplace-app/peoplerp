// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { flushAppletUiState, type AppletCtx, type SidebarAction } from "@rightplace/applet-sdk/v2";
import { AppletCtxProvider } from "../compat/appletCtx.js";
import PeopleNavRail from "./PeopleNavRail.js";

it("saves the resized category width and restores it in a fresh People mount", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });

  const container = document.createElement("div");
  document.body.append(container);

  const storage = new Map<string, string>();
  const set = vi.fn(async ({ scopeKey, valueJson }: { scopeKey: string; valueJson: string }) => {
    storage.set(scopeKey, valueJson);
  });
  let root: Root | undefined;
  const open = async (pageWidth: number) => {
    Object.defineProperty(container, "clientWidth", { configurable: true, value: pageWidth });
    const ctx = {
      sdk: {
        appletState: {
          get: async ({ scopeKey }: { scopeKey: string }) => storage.get(scopeKey) ?? null,
          set,
        },
      },
    } as unknown as AppletCtx;
    const currentRoot = createRoot(container);
    root = currentRoot;
    await act(async () => {
      currentRoot.render(
        <AppletCtxProvider value={ctx}>
          <PeopleNavRail
            view="all"
            lists={[]}
            peopleCount={0}
            canEdit={true}
            onSelectView={vi.fn()}
            onCreateList={vi.fn()}
            onEditList={vi.fn()}
            onDeleteList={vi.fn()}
          />
        </AppletCtxProvider>,
      );
    });
    return async () => {
      act(() => currentRoot.unmount());
      root = undefined;
      await flushAppletUiState(ctx);
    };
  };

  const rail = () => container.querySelector("aside")!;
  const handle = () => document.querySelector('[role="separator"]')!;
  const mouse = (target: EventTarget, type: string, clientX: number) => {
    act(() => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, buttons: type === "mouseup" ? 0 : 1 })); });
  };

  try {
    const close = await open(1000);
    expect(rail().style.width).toBe("220px");
    mouse(handle(), "mousedown", 220);
    mouse(window, "mousemove", 320);
    expect(rail().style.width).toBe("320px");
    expect(set).not.toHaveBeenCalled();
    mouse(window, "mouseup", 320);
    await close();
    expect(set.mock.calls).toEqual([[{ scopeKey: "ui:people:navWidth", valueJson: "320" }]]);

    const closeNarrow = await open(480);
    expect(rail().style.width).toBe("240px");
    mouse(handle(), "mousedown", 240);
    mouse(window, "mouseup", 240);
    await closeNarrow();
    expect(set).toHaveBeenCalledTimes(1);

    const closeRestored = await open(1000);
    expect(rail().style.width).toBe("320px");
    act(() => {
      handle().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ArrowLeft" }));
    });
    expect(rail().style.width).toBe("304px");
    await closeRestored();

    const closeReopened = await open(1000);
    expect(rail().style.width).toBe("304px");
    await closeReopened();
  } finally {
    if (root) act(() => root?.unmount());
    container.remove();
    document.getElementById("above-mask-layer")?.remove();
    vi.unstubAllGlobals();
  }
});

it("puts the menu in the app's left sidebar and draws no column there", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  const container = document.createElement("div");
  document.body.append(container);
  let send: (action: SidebarAction) => void = () => {};
  const setSidebar = vi.fn(async () => true);
  const openSidebarMenu = vi.fn(async (_token: string, _items: { id?: string; label?: string }[]) => {});
  const ctx = {
    sdk: {
      appletState: { get: async () => null, set: async () => {} },
      workspaces: {
        setSidebar,
        openSidebarMenu,
        onSidebarAction: (cb: typeof send) => { send = cb; return () => {}; },
      },
    },
  } as unknown as AppletCtx;
  const list = { id: "a", name: "Clients", icon: null, color: null, memberIds: [], createdAt: 0, updatedAt: 0 };
  const calls = { onSelectView: vi.fn(), onCreateList: vi.fn(), onEditList: vi.fn(), onDeleteList: vi.fn() };
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(
        <AppletCtxProvider value={ctx}>
          <PeopleNavRail view="all" lists={[list]} peopleCount={1} canEdit {...calls} />
        </AppletCtxProvider>,
      );
    });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 80)); });
    expect(setSidebar).toHaveBeenCalled();
    expect(container.querySelector("aside")).toBeNull();

    send({ type: "select", blockId: "lists", id: "list:a", ids: ["list:a"], modified: false });
    expect(calls.onSelectView).toHaveBeenCalledWith("list:a");
    send({ type: "sectionAction", sectionId: "people-lists", id: "new-list" });
    expect(calls.onCreateList).toHaveBeenCalledTimes(1);
    send({ type: "contextMenu", token: "t", blockId: "lists", id: "list:a", ids: ["list:a"] });
    const [, items] = openSidebarMenu.mock.calls[0]!;
    expect(items.map((item) => item.label)).toEqual(["Edit list", "Delete"]);
    send({ type: "menuItem", token: "t", itemId: items[1]!.id! });
    expect(calls.onDeleteList).toHaveBeenCalledWith(list);
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
