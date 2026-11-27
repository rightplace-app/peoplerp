// App-global persistence for the People tables' view, selection (active
// range), focused row, and scroll — the People-flavoured equivalent of the
// pages applet's `useTableViewPersistence`, backed by `ctx.sdk.appletState`
// People retains account-wide view keys across its ordinary Resource
// placements, like the directory the views display.
//
// Every table persists independently under its own scopeKey: All People uses
// the original "tableState" key (back-compat); each list uses
// `tableState:list:<id>`. The edit-panel width is shared across tables and
// lives under its own "panelWidth" key.

import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import type { TableView } from "@rightplace/smart-table";

/** Storage key for the All People table (legacy key kept for back-compat). */
export const ALL_PEOPLE_TABLE_KEY = "tableState";

/** Storage key for a list's table. */
export function listTableKey(listId: string): string {
  return `tableState:list:${listId}`;
}

export interface ActiveRange {
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
}

export interface TableState {
  /** Saved views (columns / sort / filters / widths per view). */
  views: TableView[];
  activeViewId: string | null;
  /** Active-cell selection range (restored via SmartTable.initialActiveRange). */
  activeRange: ActiveRange | null;
  /** Row key of the focused person (drives the widget). */
  focusedId: string | null;
  scrollTop: number;
  scrollLeft: number;
}

/** Width (px) of the inline edit panel — shared across all tables. */
const PANEL_WIDTH_KEY = "panelWidth";
const GLOBAL_SCOPE = {
  placeId: "",
  paneId: "",
  tabId: "",
  resourceId: "",
  projectId: "",
} as const;
export const DEFAULT_PANEL_WIDTH = 380;
export const MIN_PANEL_WIDTH = 300;
export const MAX_PANEL_WIDTH = 640;

/** The default view seeded when none is persisted. */
export function defaultView(): TableView {
  return {
    id: "default",
    label: "All people",
    sort: null,
    filters: [],
    columnOrder: [],
    columnWidths: {},
    pinState: {},
  };
}

export function emptyTableState(): TableState {
  return {
    views: [defaultView()],
    activeViewId: "default",
    activeRange: null,
    focusedId: null,
    scrollTop: 0,
    scrollLeft: 0,
  };
}

export async function loadTableState(ctx: AppletCtx, storageKey: string): Promise<TableState> {
  if (!ctx.sdk.appletState) return emptyTableState();
  const raw = await ctx.sdk.appletState.get({ ...GLOBAL_SCOPE, scopeKey: storageKey });
  if (raw == null) return emptyTableState();
  try {
    const p = JSON.parse(raw) as Partial<TableState>;
    const views = Array.isArray(p.views) && p.views.length ? p.views : [defaultView()];
    return {
      views,
      activeViewId: typeof p.activeViewId === "string" ? p.activeViewId : views[0].id,
      activeRange: p.activeRange && typeof p.activeRange === "object" ? p.activeRange : null,
      focusedId: typeof p.focusedId === "string" ? p.focusedId : null,
      scrollTop: typeof p.scrollTop === "number" ? p.scrollTop : 0,
      scrollLeft: typeof p.scrollLeft === "number" ? p.scrollLeft : 0,
    };
  } catch {
    return emptyTableState();
  }
}

export async function saveTableState(
  ctx: AppletCtx,
  storageKey: string,
  state: TableState,
): Promise<void> {
  if (!ctx.sdk.appletState) return;
  await ctx.sdk.appletState.set({ ...GLOBAL_SCOPE, scopeKey: storageKey, valueJson: JSON.stringify(state) });
}

/** Remove a list table's persisted state (called when the list is deleted). */
export async function deleteTableState(ctx: AppletCtx, storageKey: string): Promise<void> {
  const state = ctx.sdk.appletState as
    | { delete?: (args: { scopeKey: string; placeId?: string; paneId?: string; tabId?: string; resourceId?: string; projectId?: string }) => Promise<void>; set: (args: { scopeKey: string; valueJson: string; placeId?: string; paneId?: string; tabId?: string; resourceId?: string; projectId?: string }) => Promise<void> }
    | undefined;
  if (!state) return;
  // Not every host build ships appletState.delete — fall back to writing null.
  if (typeof state.delete === "function") await state.delete({ ...GLOBAL_SCOPE, scopeKey: storageKey });
  else await state.set({ ...GLOBAL_SCOPE, scopeKey: storageKey, valueJson: "null" });
}

export function clampPanelWidth(w: number): number {
  return Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, w));
}

export async function loadPanelWidth(ctx: AppletCtx): Promise<number> {
  if (!ctx.sdk.appletState) return DEFAULT_PANEL_WIDTH;
  const raw = await ctx.sdk.appletState.get({ ...GLOBAL_SCOPE, scopeKey: PANEL_WIDTH_KEY });
  const n = raw == null ? NaN : Number(raw);
  return Number.isFinite(n) ? clampPanelWidth(n) : DEFAULT_PANEL_WIDTH;
}

export async function savePanelWidth(ctx: AppletCtx, width: number): Promise<void> {
  if (!ctx.sdk.appletState) return;
  await ctx.sdk.appletState.set({
    ...GLOBAL_SCOPE,
    scopeKey: PANEL_WIDTH_KEY,
    valueJson: String(clampPanelWidth(width)),
  });
}
