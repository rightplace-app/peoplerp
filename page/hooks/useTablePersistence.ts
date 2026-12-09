// React wiring for a People table's persisted view / selection / focus /
// scroll. Hydrates once per storage key from appletState, then debounce-saves
// on change. View, active-view, and active-range flow through React state
// (they drive SmartTable props); scroll and focused-id are stored in a ref +
// saved without re-rendering (scroll fires far too often to setState on).
//
// The hook re-hydrates whenever `storageKey` changes (All People vs a list's
// table); consumers must remount the SmartTable on key change
// (key={storageKey}) so the initial* props re-apply. The edit-panel width is
// NOT part of this state — it's shared across tables via
// loadPanelWidth/savePanelWidth in lib/tablePersistence.ts.

import { useState, useEffect, useRef, useCallback } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import type { TableView } from "@rightplace/smart-table";
import {
  loadTableState, saveTableState, emptyTableState,
  type TableState, type ActiveRange,
} from "../lib/tablePersistence.js";

export interface TablePersistence {
  hydrated: boolean;
  views: TableView[];
  activeViewId: string | null;
  activeRange: ActiveRange | null;
  scrollTop: number;
  scrollLeft: number;
  focusedIdInitial: string | null;
  onViewsChange: (views: TableView[]) => void;
  onActiveViewIdChange: (id: string | null) => void;
  onActiveRangeChange: (range: ActiveRange | null) => void;
  onScrollChange: (scrollTop: number, scrollLeft: number) => void;
  setFocusedId: (id: string | null) => void;
}

export function useTablePersistence(
  ctx: AppletCtx,
  storageKey: string,
  debounceMs = 800,
): TablePersistence {
  const [state, setState] = useState<TableState>(emptyTableState);
  const [hydrated, setHydrated] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<TableState>(state);
  // The key the debounced save writes to — captured alongside `latest` so a
  // pending save never lands under the *next* table's key after a switch.
  const keyRef = useRef(storageKey);
  // Captured at each hydrate so consumers pass a stable initial scroll/focus.
  const initial = useRef<{ scrollTop: number; scrollLeft: number; focusedId: string | null }>({
    scrollTop: 0, scrollLeft: 0, focusedId: null,
  });

  useEffect(() => {
    let cancelled = false;
    // Key switch: flush any pending save for the PREVIOUS key first.
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
      void saveTableState(ctx, keyRef.current, latest.current);
    }
    keyRef.current = storageKey;
    setHydrated(false);
    loadTableState(ctx, storageKey).then((s) => {
      if (cancelled) return;
      latest.current = s;
      initial.current = { scrollTop: s.scrollTop, scrollLeft: s.scrollLeft, focusedId: s.focusedId };
      setState(s);
      setHydrated(true);
    });
    return () => { cancelled = true; };
  }, [ctx, storageKey]);

  const scheduleSave = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void saveTableState(ctx, keyRef.current, latest.current);
    }, debounceMs);
  }, [ctx, debounceMs]);

  // State-updating change (re-renders — drives SmartTable props).
  // Merge the patch into `latest.current` (the full save snapshot) rather than
  // rebuilding it from React `prev` — otherwise ref-only fields written by
  // patchRef (scroll, focusedId) get clobbered back to their stale React-state
  // values and never persist.
  const patchState = useCallback((patch: Partial<TableState>) => {
    setState((prev) => ({ ...prev, ...patch }));
    latest.current = { ...latest.current, ...patch };
    scheduleSave();
  }, [scheduleSave]);

  // Ref-only change (no re-render — for high-frequency / mount-only reads).
  const patchRef = useCallback((patch: Partial<TableState>) => {
    latest.current = { ...latest.current, ...patch };
    scheduleSave();
  }, [scheduleSave]);

  // Flush pending save on unmount.
  useEffect(() => () => {
    if (timer.current) {
      clearTimeout(timer.current);
      void saveTableState(ctx, keyRef.current, latest.current);
    }
  }, [ctx]);

  const onViewsChange = useCallback((views: TableView[]) => patchState({ views }), [patchState]);
  const onActiveViewIdChange = useCallback((activeViewId: string | null) => patchState({ activeViewId }), [patchState]);
  const onActiveRangeChange = useCallback((activeRange: ActiveRange | null) => patchState({ activeRange }), [patchState]);
  const onScrollChange = useCallback((scrollTop: number, scrollLeft: number) => patchRef({ scrollTop, scrollLeft }), [patchRef]);
  const setFocusedId = useCallback((focusedId: string | null) => patchRef({ focusedId }), [patchRef]);

  return {
    hydrated,
    views: state.views,
    activeViewId: state.activeViewId,
    activeRange: state.activeRange,
    scrollTop: initial.current.scrollTop,
    scrollLeft: initial.current.scrollLeft,
    focusedIdInitial: initial.current.focusedId,
    onViewsChange,
    onActiveViewIdChange,
    onActiveRangeChange,
    onScrollChange,
    setFocusedId,
  };
}
