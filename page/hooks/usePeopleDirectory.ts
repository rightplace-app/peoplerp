import { useCallback, useEffect, useRef, useState } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import {
  compareAndSetPeopleStore, loadPeopleStoreSnapshot,
  type PeopleStoreSnapshot, type PeopleStoreUpdates,
} from "../lib/peopleStore.js";
import { runSync } from "../lib/syncEngine.js";

type ViewListener = (source: AppletCtx, session: NonNullable<PeopleStoreSnapshot["session"]>) => void;
const directoryListeners = new Set<ViewListener>();

interface SyncOutcome {
  error?: string;
}

export function usePeopleDirectory(ctx: AppletCtx, autoSync = false) {
  const snapshotRef = useRef<PeopleStoreSnapshot | null>(null);
  const conflictRef = useRef(false);
  const readRequest = useRef(0);
  const mounted = useRef(false);
  const [snapshot, setSnapshot] = useState<PeopleStoreSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [outcome, setOutcome] = useState<SyncOutcome | null>(null);

  const applySnapshot = useCallback((next: PeopleStoreSnapshot) => {
    const current = snapshotRef.current;
    if (current?.session && current.session.accountUuid === next.session?.accountUuid
        && current.session.generation === next.session.generation) {
      const selection = current.syncConfig.selected;
      const sameSelection = selection.length === next.syncConfig.selected.length
        && selection.every((key, index) => key === next.syncConfig.selected[index]);
      next = {
        ...next,
        people: current.raw.people === next.raw.people ? current.people : next.people,
        lists: current.raw.lists === next.raw.lists ? current.lists : next.lists,
        syncConfig: sameSelection ? { ...next.syncConfig, selected: selection } : next.syncConfig,
        vocab: current.raw.vocab === next.raw.vocab ? current.vocab : next.vocab,
        dismissedPairs: current.raw.dupDismissed === next.raw.dupDismissed ? current.dismissedPairs : next.dismissedPairs,
      };
    }
    snapshotRef.current = next;
    setSnapshot(next);
  }, []);

  const reload = useCallback(async (retry = true) => {
    const request = ++readRequest.current;
    try {
      const next = await loadPeopleStoreSnapshot(ctx);
      if (!mounted.current || request !== readRequest.current) return null;
      if (retry) {
        conflictRef.current = false;
        setConflict(false);
      }
      if (conflictRef.current) return null;
      applySnapshot(next);
      setError(null);
      return next;
    } catch (cause) {
      if (mounted.current && request === readRequest.current) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
      return null;
    } finally {
      if (mounted.current && request === readRequest.current) setLoading(false);
    }
  }, [ctx, applySnapshot]);

  const commit = useCallback(async (
    updates: PeopleStoreUpdates,
    base = snapshotRef.current,
  ): Promise<PeopleStoreSnapshot | null> => {
    if (conflictRef.current) return null;
    if (!base || base.readOnly) {
      setError("People data has not loaded. Reload before editing.");
      return null;
    }
    try {
      const next = await compareAndSetPeopleStore(ctx, base, updates);
      if (next) {
        if (mounted.current && !conflictRef.current && snapshotRef.current === base) {
          applySnapshot(next);
        }
        // A modal and its Browse view mount separately. After a commit, let the
        // other views read a fresh snapshot without adopting this mount's draft.
        if (next.session) {
          for (const listener of directoryListeners) listener(ctx, next.session);
        }
        if (mounted.current) void reload(false);
        return next;
      }
    } catch (cause) {
      // A rejected IPC result does not establish whether the write committed.
      setError(cause instanceof Error ? cause.message : String(cause));
    }
    conflictRef.current = true;
    setConflict(true);
    return null;
  }, [ctx, applySnapshot, reload]);

  const commitState = useCallback(async (updates: PeopleStoreUpdates) => {
    return (await commit(updates)) !== null;
  }, [commit]);

  const doSync = useCallback(async (base = snapshotRef.current) => {
    if (!base || base.readOnly || base.syncConfig.selected.length === 0) return;
    setSyncing(true);
    try {
      const { people, staleSelections } = await runSync(ctx, base.people, base.syncConfig);
      const stale = new Set(staleSelections);
      // Check the same records and source selection that produced this result.
      const next = await commit({
        people,
        syncConfig: {
          selected: base.syncConfig.selected.filter((key) => !stale.has(key)),
          lastSyncedAt: Date.now(),
        },
      }, base);
      setOutcome(next ? null : {
        error: "The People directory changed in another view. Reload it before syncing again.",
      });
    } catch (cause) {
      setOutcome({ error: String(cause) });
    } finally {
      setSyncing(false);
    }
  }, [ctx, commit]);

  const saveSources = useCallback(async (selected: string[]) => {
    const base = snapshotRef.current;
    if (!base) return;
    const next = await commit({ syncConfig: { ...base.syncConfig, selected } }, base);
    if (next) await doSync(next);
  }, [commit, doSync]);

  useEffect(() => {
    mounted.current = true;
    const onDirectoryChange: ViewListener = (source, session) => {
      const local = snapshotRef.current?.session;
      if (source !== ctx && !conflictRef.current && local?.accountUuid === session.accountUuid
          && local.generation === session.generation) {
        void reload(false);
      }
    };
    directoryListeners.add(onDirectoryChange);
    void reload().then((initial) => {
      if (mounted.current && autoSync && initial) void doSync(initial);
    });
    return () => {
      mounted.current = false;
      readRequest.current += 1;
      directoryListeners.delete(onDirectoryChange);
    };
  }, [ctx, autoSync, reload, doSync]);

  return { snapshot, snapshotRef, loading, error, conflict, reload, commitState, doSync, syncing, outcome, saveSources };
}

export function peopleSyncStatus(
  snapshot: PeopleStoreSnapshot | null,
  syncing: boolean,
  error?: string,
): string | null {
  if (syncing) return "Syncing…";
  if (error) return "Sync failed";
  const config = snapshot?.syncConfig;
  if (!config?.lastSyncedAt) return null;
  const minutes = Math.floor((Date.now() - config.lastSyncedAt) / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const time = minutes < 1 ? "just now" : hours < 1 ? `${minutes}m ago`
    : days < 1 ? `${hours}h ago` : days < 30 ? `${days}d ago` : `${Math.floor(days / 30)}mo ago`;
  const sources = config.selected.length;
  return `Synced ${time} · ${sources} source${sources === 1 ? "" : "s"}`;
}
