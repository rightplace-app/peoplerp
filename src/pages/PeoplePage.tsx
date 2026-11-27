import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Plus, Trash2, X, Loader2, RefreshCw, List, UserMinus, MoreHorizontal, ChevronDown,
  Mail, Globe, ShoppingBag, ShoppingCart, CreditCard, Send, Download, Upload, Merge,
} from "lucide-react";
import { SmartTable, type ColumnDef, type TableView } from "@rightplace/smart-table";
import {
  Button, ResizeHandle,
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent,
  useToast,
  type ContextMenuItem,
} from "@rightplace/ui";
import { useAppletCtx } from "@rightplace/applet-host-compat/compat/appletCtx";
import PersonAvatar from "../components/PersonAvatar.js";
import type { Person, PeopleList, NoteEntry, Task } from "../types.js";
import {
  DEFAULT_PANEL_WIDTH, clampPanelWidth, loadPanelWidth, savePanelWidth,
  ALL_PEOPLE_TABLE_KEY, listTableKey, deleteTableState, loadTableState,
} from "../lib/tablePersistence.js";
import { usePeopleDirectory, peopleSyncStatus } from "../hooks/usePeopleDirectory.js";
import { useTablePersistence } from "../hooks/useTablePersistence.js";
import { openTasks } from "../lib/tasks.js";
import ExportModal from "../components/ExportModal.js";
import ImportWizard from "../components/import/ImportWizard.js";
import { applyPlan, type ImportPlan } from "../lib/importEngine.js";
import DuplicatesView from "../components/DuplicatesView.js";
import MergeModal from "../components/MergeModal.js";
import { findDuplicatePairs, pairKey, type DupPair } from "../lib/dedup.js";
import { vocabIndex, chipStyle, EMPTY_VOCAB, type Vocab, type VocabItem } from "../lib/vocab.js";
import { ADAPTERS } from "../sources/adapters.js";
import PersonDetailPanel from "../components/panel/PersonDetailPanel.js";
import ChipSelect from "../components/ChipSelect.js";
import CreateListModal from "../components/CreateListModal.js";
import EditListModal from "../components/EditListModal.js";
import { ListIcon } from "../components/ListPick.js";
import ConfirmDialog from "../components/ConfirmDialog.js";
import PeopleNavRail from "../components/PeopleNavRail.js";
import "./people.css";

/** Applet-local directory view or a selected saved list. */
type View = string;

const uniq = (ids: string[]) => Array.from(new Set(ids));

/** Adapter type → human label, for the create-list modal's Source filter. */
const SOURCE_LABELS: Record<string, string> = Object.fromEntries(
  ADAPTERS.map((a) => [a.type, a.label]),
);

const DASH = "—";
const EMPTY_PEOPLE: Person[] = [];
const EMPTY_LISTS: PeopleList[] = [];
const EMPTY_DISMISSED_PAIRS = new Set<string>();

// Source-type → badge icon (mirrors the adapter `icon` names).
const SOURCE_ICON: Record<string, typeof Mail> = {
  email: Mail,
  "wp-users": Globe,
  "woo-customers": ShoppingCart,
  "shopify-customers": ShoppingBag,
  surecart: CreditCard,
  "bulk-email": Send,
};

/** Absolute "Jul 2, 2026, 3:04 PM" for the Updated column. */
function formatDateTime(ms: number | null): string {
  if (!ms) return DASH;
  return new Date(ms).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Local YYYY-MM-DD (for the Updated column's date-range filter). */
function toYmd(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Split a comma-joined accessor string back into the row's values for a
 *  multi-select filter (drops the DASH placeholder). */
function splitFilterValues(v: unknown): string[] {
  return String(v ?? "")
    .split(", ")
    .map((s) => s.trim())
    .filter((s) => s && s !== DASH);
}

export default function PeoplePage() {
  const ctx = useAppletCtx();
  const toast = useToast();
  const {
    snapshot: directorySnapshot, snapshotRef: directorySnapshotRef,
    loading, error: stateLoadError, conflict: stateConflict, reload: reloadDirectory,
    commitState, doSync, syncing, outcome,
  } = usePeopleDirectory(ctx, true);
  const people = directorySnapshot?.people ?? EMPTY_PEOPLE;
  const lists = directorySnapshot?.lists ?? EMPTY_LISTS;
  const dismissedPairs = directorySnapshot?.dismissedPairs ?? EMPTY_DISMISSED_PAIRS;
  const vocab = directorySnapshot?.vocab ?? EMPTY_VOCAB;
  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const undoSnapshot = useRef<{
    people: Person[];
    lists: PeopleList[];
    dismissedPairs?: Set<string>;
    label: string;
  } | null>(null);
  // Duplicate review.
  const [dupsOpen, setDupsOpen] = useState(false);
  const [dupBannerHidden, setDupBannerHidden] = useState(false);
  const [mergePair, setMergePair] = useState<DupPair | null>(null);

  // Lists (static membership; spec 2026-07-01-people-lists).
  const listsRef = useRef<PeopleList[]>([]);
  listsRef.current = lists;
  const [createListOpen, setCreateListOpen] = useState(false);
  // The All People table's saved views, loaded fresh when the create modal
  // opens (its view picker seeds from them even while viewing a list).
  const [createListViews, setCreateListViews] = useState<TableView[]>([]);
  const [editingList, setEditingList] = useState<PeopleList | null>(null);
  const [pendingListDelete, setPendingListDelete] = useState<PeopleList | null>(null);
  // Remove-from-list confirmation ({ listId, ids }).
  const [pendingRemove, setPendingRemove] = useState<{ listId: string; ids: string[] } | null>(null);
  // Bulk person-delete confirmation (selected row ids).
  const [pendingBulkDelete, setPendingBulkDelete] = useState<string[] | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Row multi-selection (mirrors SmartTable's internal checkbox selection).
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const [addingPerson, setAddingPerson] = useState(false);

  // Width of the details panel (hydrated from persisted state; drag to
  // resize, persisted on drag end). Shared across all tables.
  const [panelWidth, setPanelWidthState] = useState(DEFAULT_PANEL_WIDTH);

  // Delete confirmation
  const [pendingDelete, setPendingDelete] = useState<Person | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Transient inline-edit error (e.g. duplicate email); cleared on next edit.
  const [editError, setEditError] = useState<string | null>(null);
  const [view, setView] = useState<View>("all");
  const readOnly = directorySnapshot?.readOnly ?? false;

  useEffect(() => {
    setMergePair((previous) => {
      if (!previous) return null;
      const a = people.find((person) => person.id === previous.a.id);
      const b = people.find((person) => person.id === previous.b.id);
      if (!a || !b) return null;
      return a === previous.a && b === previous.b ? previous : { ...previous, a, b };
    });
  }, [people]);

  // Active list, when viewing one.
  const activeListId = view.startsWith("list:") ? view.slice("list:".length) : null;
  const activeList = activeListId ? lists.find((l) => l.id === activeListId) ?? null : null;

  // A `list:<id>` view whose list no longer exists (deleted elsewhere / stale
  // persisted atom) falls back to All People.
  useEffect(() => {
    if (!loading && activeListId && !activeList) setView("all");
  }, [loading, activeListId, activeList, setView]);

  // Persisted table view / selection (active range) / focus / scroll — one
  // bucket per table (All People vs each list).
  const storageKey = activeList ? listTableKey(activeList.id) : ALL_PEOPLE_TABLE_KEY;
  const tp = useTablePersistence(ctx, storageKey);
  const ready = !loading && tp.hydrated;

  // Clear row selection when switching tables (the remounted SmartTable
  // starts unselected; our mirror must match).
  useEffect(() => {
    setSelectedKeys(new Set());
  }, [storageKey]);

  const [focusedId, setFocusedId] = useState<string | null>(null);
  const focusedIdRef = useRef(focusedId);
  focusedIdRef.current = focusedId;
  const focusSeeded = useRef<string | null>(null);

  // Request to scroll a row into view + highlight it (from the editor's locate
  // button). Bump the nonce on each request so re-clicking re-focuses.
  const [focusReq, setFocusReq] = useState<{ key: string; nonce: number } | null>(null);
  const locateInTable = useCallback((personId: string) => {
    setFocusReq((prev) => ({ key: personId, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  // Seed the focused row from persisted state, once per table.
  useEffect(() => {
    if (ready && focusSeeded.current !== storageKey) {
      focusSeeded.current = storageKey;
      setFocusedId(tp.focusedIdInitial);
    }
  }, [ready, storageKey, tp.focusedIdInitial]);

  // NOTE: `tp` is a fresh object every render, so depend on its STABLE callbacks
  // (useCallback'd inside the hook), never `tp` itself — otherwise these become
  // new every render and SmartTable's effects that list them as deps re-fire on
  // every render (the range one setStates → infinite render loop).
  const tpSetFocusedId = tp.setFocusedId;
  const tpOnActiveRangeChange = tp.onActiveRangeChange;
  const handleActiveCell = useCallback(
    (info: { rowKey: string } | null) => {
      const id = info?.rowKey ?? null;
      setFocusedId(id);
      tpSetFocusedId(id);
    },
    [tpSetFocusedId],
  );
  const handleCellRangeChange = useCallback(
    (r: { minRow: number; maxRow: number; minCol: number; maxCol: number } | null) =>
      tpOnActiveRangeChange(
        r ? { minRow: r.minRow, maxRow: r.maxRow, minCol: r.minCol, maxCol: r.maxCol } : null,
      ),
    [tpOnActiveRangeChange],
  );

  useEffect(() => {
    let active = true;
    void loadPanelWidth(ctx).then((width) => {
      if (active) setPanelWidthState(width);
    }).catch(() => {});
    return () => { active = false; };
  }, [ctx]);

  // ── Lists: persistence + membership ops ───────────────────────────────────

  const persistLists = useCallback(
    async (next: PeopleList[]) => commitState({ lists: next }),
    [commitState],
  );

  /** Add people to a list (idempotent). */
  const addToList = useCallback(
    (listId: string, ids: string[]) =>
      persistLists(
        listsRef.current.map((l) =>
          l.id === listId
            ? { ...l, memberIds: uniq([...l.memberIds, ...ids]), updatedAt: Date.now() }
            : l,
        ),
      ),
    [persistLists],
  );

  /** Remove people from a list. */
  const removeFromList = useCallback(
    (listId: string, ids: string[]) =>
      persistLists(
        listsRef.current.map((l) =>
          l.id === listId
            ? { ...l, memberIds: l.memberIds.filter((id) => !ids.includes(id)), updatedAt: Date.now() }
            : l,
        ),
      ),
    [persistLists],
  );

  /** Context-menu toggle: all targets member → remove, else add. */
  const toggleMembership = useCallback(
    (listId: string, ids: string[]) => {
      const l = listsRef.current.find((x) => x.id === listId);
      if (!l) return;
      const allIn = ids.every((id) => l.memberIds.includes(id));
      void (allIn ? removeFromList(listId, ids) : addToList(listId, ids));
    },
    [addToList, removeFromList],
  );

  const openCreateList = useCallback(() => {
    if (readOnly) return;
    void loadTableState(ctx, ALL_PEOPLE_TABLE_KEY).then((state) => {
      setCreateListViews(state.views);
      setCreateListOpen(true);
    });
  }, [ctx, readOnly]);

  const handleCreateList = useCallback(
    async (name: string, memberIds: string[], icon: string | null, color: string | null) => {
      const now = Date.now();
      const list: PeopleList = {
        id: crypto.randomUUID ? crypto.randomUUID() : String(now),
        name,
        icon,
        color,
        memberIds: uniq(memberIds),
        createdAt: now,
        updatedAt: now,
      };
      if (!await persistLists([...listsRef.current, list])) {
        throw new Error("The directory changed. Reload before creating this list.");
      }
      setView(`list:${list.id}`);
    },
    [persistLists, setView],
  );

  const handleEditList = useCallback(
    async (name: string, icon: string | null, color: string | null) => {
      if (!editingList) return;
      if (!await persistLists(
        listsRef.current.map((l) =>
          l.id === editingList.id ? { ...l, name, icon, color, updatedAt: Date.now() } : l,
        ),
      )) throw new Error("The directory changed. Reload before saving this list.");
    },
    [editingList, persistLists],
  );

  const handleDeleteList = useCallback(async () => {
    if (!pendingListDelete) return;
    const id = pendingListDelete.id;
    setBulkBusy(true);
    try {
      if (!await persistLists(listsRef.current.filter((l) => l.id !== id))) return;
      void deleteTableState(ctx, listTableKey(id));
      if (view === `list:${id}`) setView("all");
      setPendingListDelete(null);
    } finally {
      setBulkBusy(false);
    }
  }, [pendingListDelete, persistLists, ctx, view, setView]);

  const persist = useCallback(
    async (next: Person[]) => commitState({ people: next }),
    [commitState],
  );

  const handleVocabChange = useCallback(
    async (next: Vocab) => commitState({ vocab: next }),
    [commitState],
  );

  const handleCreateVocab = useCallback(
    (kind: "role" | "tag", item: VocabItem) => {
      const list = kind === "role" ? vocab.roles : vocab.tags;
      if (list.some((entry) => entry.name.trim().toLowerCase() === item.name.trim().toLowerCase())) return;
      const next: Vocab = kind === "role"
        ? { ...vocab, roles: [...vocab.roles, item] }
        : { ...vocab, tags: [...vocab.tags, item] };
      void handleVocabChange(next);
    },
    [vocab, handleVocabChange],
  );

  const handleSave = useCallback(
    async (person: Person, listIds: string[]) => {
      // Guard against duplicate primary emails (case-insensitive).
      const email = person.primaryEmail?.trim().toLowerCase();
      if (email) {
        const conflict = people.find(
          (p) => p.id !== person.id && (p.primaryEmail || "").trim().toLowerCase() === email,
        );
        if (conflict) {
          throw new Error(
            `${conflict.name || conflict.primaryEmail} already uses ${person.primaryEmail}.`,
          );
        }
      }
      const exists = people.some((p) => p.id === person.id);
      const next = exists
        ? people.map((p) => (p.id === person.id ? person : p))
        : [...people, person];
      const memberships = new Set(listIds);
      const now = Date.now();
      const nextLists = listsRef.current.map((list) => {
        const shouldContain = memberships.has(list.id);
        const contains = list.memberIds.includes(person.id);
        if (shouldContain === contains) return list;
        return {
          ...list,
          memberIds: shouldContain
            ? [...list.memberIds, person.id]
            : list.memberIds.filter((id) => id !== person.id),
          updatedAt: now,
        };
      });
      if (!await commitState({ people: next, lists: nextLists })) {
        throw new Error("The People directory changed in another view. Reload it, then save your draft again.");
      }
    },
    [people, commitState],
  );

  /** Notes save path — no form semantics, no lock-field churn (Phase 1). */
  const handleNotesChange = useCallback(
    async (personId: string, notes: NoteEntry[]) => {
      const next = people.map((p) =>
        p.id === personId ? { ...p, notes, updatedAt: Date.now() } : p,
      );
      await persist(next);
    },
    [people, persist],
  );

  /** Targeted person patch — no form semantics, no lock-field churn (Phase 2). */
  const patchPerson = useCallback(
    async (personId: string, patch: Partial<Person>) => {
      const next = people.map((p) =>
        p.id === personId ? { ...p, ...patch, updatedAt: Date.now() } : p,
      );
      await persist(next);
    },
    [people, persist],
  );

  const handleTasksChange = useCallback(
    (personId: string, tasks: Task[]) => patchPerson(personId, { tasks }),
    [patchPerson],
  );
  const handleNextStepChange = useCallback(
    (personId: string, nextStep: string | null) => patchPerson(personId, { nextStep }),
    [patchPerson],
  );
  /** Task completion writes a timeline note. */
  const handleNoteAppend = useCallback(
    async (personId: string, body: string) => {
      const target = people.find((p) => p.id === personId);
      if (!target) return;
      const now = Date.now();
      await patchPerson(personId, {
        notes: [
          { id: crypto.randomUUID ? crypto.randomUUID() : `n_${now}`, body, createdAt: now, updatedAt: now },
          ...target.notes,
        ],
      });
    },
    [people, patchPerson],
  );

  const handleCellEdit = useCallback(
    (rowKey: string, columnId: string, value: unknown) => {
      setEditError(null);
      const target = people.find((p) => p.id === rowKey);
      if (!target) return;

      const toArray = (v: unknown): string[] =>
        Array.isArray(v)
          ? (v as string[]).map((s) => String(s).trim()).filter(Boolean)
          : String(v ?? "")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);

      let patch: Partial<Person>;
      switch (columnId) {
        case "name":
          patch = { name: String(value ?? "").trim() };
          break;
        case "email": {
          const email = String(value ?? "").trim();
          const lower = email.toLowerCase();
          if (lower) {
            const conflict = people.find(
              (p) => p.id !== rowKey && (p.primaryEmail || "").trim().toLowerCase() === lower,
            );
            if (conflict) {
              setEditError(
                `${conflict.name || conflict.primaryEmail} already uses ${email}.`,
              );
              return; // reject — data unchanged, cell reverts on re-render
            }
          }
          patch = { primaryEmail: email || null };
          break;
        }
        case "company":
          patch = { company: String(value ?? "").trim() || null };
          break;
        case "roles":
          patch = { roles: toArray(value) };
          break;
        case "tags":
          patch = { tags: toArray(value) };
          break;
        default:
          return; // non-editable column
      }

      const locked = new Set(target.lockedFields);
      locked.add(columnId === "email" ? "primaryEmail" : columnId);
      const updated: Person = {
        ...target,
        ...patch,
        lockedFields: Array.from(locked),
        updatedAt: Date.now(),
      };
      void persist(people.map((p) => (p.id === rowKey ? updated : p)));
    },
    [people, persist],
  );

  const handleDelete = useCallback(async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const deletedId = pendingDelete.id;
      const nextPeople = people.filter((p) => p.id !== deletedId);
      const nextLists = listsRef.current.map((list) => list.memberIds.includes(deletedId)
        ? { ...list, memberIds: list.memberIds.filter((id) => id !== deletedId), updatedAt: Date.now() }
        : list);
      if (await commitState({ people: nextPeople, lists: nextLists })) setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  }, [pendingDelete, people, commitState]);

  // ── Bulk actions (selection bar + context menu on multi-selection) ────────

  /** Confirmed remove-from-list (context menu / selection bar). */
  const handleRemoveFromList = useCallback(async () => {
    if (!pendingRemove) return;
    setBulkBusy(true);
    try {
      if (!await removeFromList(pendingRemove.listId, pendingRemove.ids)) return;
      setSelectedKeys(new Set());
      setPendingRemove(null);
    } finally {
      setBulkBusy(false);
    }
  }, [pendingRemove, removeFromList]);

  /** Confirmed bulk person delete. */
  const handleBulkDelete = useCallback(async () => {
    if (!pendingBulkDelete) return;
    setBulkBusy(true);
    try {
      const deleted = new Set(pendingBulkDelete);
      const nextPeople = people.filter((p) => !deleted.has(p.id));
      const nextLists = listsRef.current.map((list) => list.memberIds.some((id) => deleted.has(id))
        ? { ...list, memberIds: list.memberIds.filter((id) => !deleted.has(id)), updatedAt: Date.now() }
        : list);
      if (!await commitState({ people: nextPeople, lists: nextLists })) return;
      setSelectedKeys(new Set());
      setPendingBulkDelete(null);
    } finally {
      setBulkBusy(false);
    }
  }, [pendingBulkDelete, people, commitState]);

  /** Bulk add a role/tag to the selected people (locks the field). */
  const bulkAddVocab = useCallback(
    (kind: "role" | "tag", name: string, ids: string[]) => {
      const now = Date.now();
      const field = kind === "role" ? "roles" : "tags";
      void persist(
        people.map((p) => {
          if (!ids.includes(p.id)) return p;
          const values = kind === "role" ? p.roles : p.tags;
          if (values.some((v) => v.toLowerCase() === name.toLowerCase())) return p;
          const locked = new Set(p.lockedFields);
          locked.add(field);
          return {
            ...p,
            [field]: [...values, name],
            lockedFields: Array.from(locked),
            updatedAt: now,
          } as Person;
        }),
      );
    },
    [people, persist],
  );

  const openAdd = useCallback(() => setAddingPerson(true), []);
  const closeAdd = useCallback(() => setAddingPerson(false), []);
  const openPerson = useCallback((personId: string) => {
    setAddingPerson(false);
    handleActiveCell({ rowKey: personId });
  }, [handleActiveCell]);
  const closePerson = useCallback(() => handleActiveCell(null), [handleActiveCell]);

  const reopenPersonFromCell = (event: React.MouseEvent<HTMLDivElement>) => {
    if (focusedId !== null || addingPerson || !(event.target instanceof Element)) return;
    if (event.target.closest("button, a, input, textarea, select, [role=button], [contenteditable=true]")) return;
    const cell = event.target.closest<HTMLTableCellElement>("td[data-row-key]");
    if (cell && event.currentTarget.contains(cell) && cell.dataset.rowKey) {
      handleActiveCell({ rowKey: cell.dataset.rowKey });
    }
  };

  // Drag the divider between table and panel; persist the final width.
  // (Width is seeded from its own `panelWidth` scopeKey in the initial load —
  // shared across All People and every list table.)
  const startResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = panelWidth;
      let latest = startWidth;
      const onMove = (ev: MouseEvent) => {
        // Divider sits on the panel's left edge → dragging left widens it.
        latest = clampPanelWidth(startWidth + (startX - ev.clientX));
        setPanelWidthState(latest);
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        void savePanelWidth(ctx, latest);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    },
    [panelWidth, ctx],
  );

  // person id → lists containing them (drives the computed "Lists" column).
  const listsByPerson = useMemo(() => {
    const m = new Map<string, PeopleList[]>();
    for (const l of lists) {
      for (const id of l.memberIds) {
        const arr = m.get(id);
        if (arr) arr.push(l);
        else m.set(id, [l]);
      }
    }
    return m;
  }, [lists]);

  // person id → list names (for CSV export's Lists column).
  const listNamesById = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const [pid, ls] of listsByPerson) m[pid] = ls.map((l) => l.name);
    return m;
  }, [listsByPerson]);

  const handleExported = useCallback(
    (count: number, format: "csv" | "vcf") => {
      void ctx.events
        .emit("activity.log", {
          title: `Exported ${count} ${count === 1 ? "person" : "people"} to ${format === "csv" ? "CSV" : "vCard"}`,
          severity: "info",
        })
        .catch(() => {});
      toast({ title: `Exported ${count} ${count === 1 ? "person" : "people"}`, severity: "success" });
    },
    [ctx, toast],
  );

  const undoImport = useCallback(async () => {
    const snap = undoSnapshot.current;
    if (!snap) return;
    const restored = await commitState({
      people: snap.people,
      lists: snap.lists,
      ...(snap.dismissedPairs ? { dismissedPairs: snap.dismissedPairs } : {}),
    });
    if (!restored) return;
    undoSnapshot.current = null;
    void ctx.events.emit("activity.log", { title: `Import undone (${snap.label})`, severity: "warning" }).catch(() => {});
    toast({ title: "Import undone", severity: "info" });
  }, [commitState, ctx, toast]);

  const handleImport = useCallback(
    async (
      plan: ImportPlan,
      meta: { filename: string; source: "csv" | "vcard" },
      addToListId: string | null,
      newListName: string | null,
    ) => {
      if (syncing) throw new Error("Sync in progress — try again in a moment.");
      const importId = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
      const nextPeople = applyPlan(plan, people, { ...meta, importId });
      const importedIds = nextPeople
        .filter((p) => p.sources.some((s) => s.resourceId === importId))
        .map((p) => p.id);
      let nextLists = [...lists];
      if (importedIds.length && (addToListId || newListName)) {
        if (newListName) {
          const now = Date.now();
          nextLists.push({
            id: crypto.randomUUID ? crypto.randomUUID() : String(now),
            name: newListName,
            icon: null,
            color: null,
            memberIds: uniq(importedIds),
            createdAt: now,
            updatedAt: now,
          });
        } else if (addToListId) {
          nextLists = nextLists.map((list) => list.id === addToListId
            ? { ...list, memberIds: uniq([...list.memberIds, ...importedIds]), updatedAt: Date.now() }
            : list);
        }
      }
      if (!await commitState({ people: nextPeople, lists: nextLists })) {
        throw new Error("The People directory changed in another view. Reload it before importing again.");
      }
      undoSnapshot.current = { people: [...people], lists: [...lists], label: meta.filename };
      void ctx.events
        .emit("activity.log", { title: `Imported ${plan.entries.length} people from ${meta.filename}`, severity: "success" })
        .catch(() => {});
      toast({
        title: `Imported ${plan.entries.length} people. Click to undo.`,
        severity: "success",
        onClick: () => void undoImport(),
      });
    },
    [people, lists, commitState, ctx, toast, syncing, undoImport],
  );

  // ── Duplicate detection + merge ─────────────────────────────────────────
  const dupPairs = useMemo(() => findDuplicatePairs(people, dismissedPairs), [people, dismissedPairs]);

  const handleDismissPair = useCallback(
    async (pair: DupPair) => {
      const next = new Set(directorySnapshotRef.current?.dismissedPairs ?? []);
      next.add(pair.key);
      if (!await commitState({ dismissedPairs: next })) return;
      void ctx.events.emit("activity.log", { title: "Dismissed duplicate suggestion", severity: "info" }).catch(() => {});
    },
    [ctx, commitState],
  );

  const handleMerge = useCallback(
    async (merged: Person, loserId: string) => {
      const loser = people.find((p) => p.id === loserId);
      const previousDismissed = new Set(directorySnapshotRef.current?.dismissedPairs ?? []);
      const nextPeople = people.filter((p) => p.id !== loserId).map((p) => (p.id === merged.id ? merged : p));
      const nextLists = lists.map((l) =>
          l.memberIds.includes(loserId)
            ? { ...l, memberIds: [...new Set(l.memberIds.map((id) => (id === loserId ? merged.id : id)))], updatedAt: Date.now() }
            : l,
      );
      const nextDismissed = new Set(directorySnapshotRef.current?.dismissedPairs ?? []);
      nextDismissed.delete(pairKey(merged.id, loserId));
      if (!await commitState({ people: nextPeople, lists: nextLists, dismissedPairs: nextDismissed })) {
        throw new Error("The directory changed. Reload before merging these records.");
      }
      undoSnapshot.current = {
        people: [...people], lists: [...lists],
        dismissedPairs: previousDismissed,
        label: "merge",
      };
      setSelectedKeys(new Set());
      if (focusedIdRef.current === loserId) handleActiveCell({ rowKey: merged.id });
      void ctx.events
        .emit("activity.log", {
          title: `Merged ${loser?.name || "person"} into ${merged.name || "person"}`,
          severity: "success",
        })
        .catch(() => {});
      toast({ title: "Merged. Click to undo.", severity: "success", onClick: () => void undoImport() });
    },
    [people, lists, commitState, handleActiveCell, ctx, toast, undoImport],
  );

  // Distinct values for the multi-select column filters (roles / tags / sources
  // / lists), computed from the current data.
  const roleFilterOptions = useMemo(
    () => Array.from(new Set(people.flatMap((p) => p.roles))).sort((a, b) => a.localeCompare(b)),
    [people],
  );
  const tagFilterOptions = useMemo(
    () => Array.from(new Set(people.flatMap((p) => p.tags))).sort((a, b) => a.localeCompare(b)),
    [people],
  );
  const sourceFilterOptions = useMemo(
    () =>
      Array.from(
        new Set(people.flatMap((p) => p.sources.map((s) => SOURCE_LABELS[s.type] ?? s.type))),
      ).sort((a, b) => a.localeCompare(b)),
    [people],
  );
  const listFilterOptions = useMemo(() => lists.map((l) => l.name), [lists]);

  const columns = useMemo<ColumnDef<Person>[]>(
    () => {
      const roleIdx = vocabIndex(vocab.roles);
      const tagIdx = vocabIndex(vocab.tags);
      const renderChips = (names: string[], idx: Map<string, VocabItem>) =>
        names.length ? (
          <div className="page-people__chips flex flex-wrap items-center gap-1">
            {names.map((n) => (
              <span
                key={n}
                className="page-people__chip rounded px-1.5 py-0.5 leading-none"
                style={chipStyle(idx.get(n.trim().toLowerCase())?.color)}
              >
                {n}
              </span>
            ))}
          </div>
        ) : (
          DASH
        );
      return [
      {
        id: "name",
        header: "Name",
        editable: true,
        editType: "text",
        fillBehavior: "none",
        accessorFn: (row) => row.name || DASH,
        cell: ({ row }) => (
          <div className="page-people__name group/name flex items-center gap-2 min-w-0">
            <PersonAvatar
              avatarUrl={row.avatarUrl}
              email={row.primaryEmail}
              name={row.name}
              size={20}
              className="page-people__avatar"
            />
            <span className="min-w-0 flex-1 truncate">{row.name || DASH}</span>
            <button
              type="button"
              title="Open details"
              className="page-people__open-btn shrink-0 opacity-0 group-hover/name:opacity-70 hover:!opacity-100 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-medium leading-none bg-foreground/[0.06] hover:bg-foreground/10 whitespace-nowrap cursor-pointer"
              style={{ fontSize: "10px" }}
              onClick={(e) => {
                e.stopPropagation();
                openPerson(row.id);
              }}
            >
              Open
            </button>
          </div>
        ),
        width: 200,
        minWidth: 120,
        sortable: true,
        filterable: true,
      },
      {
        id: "email",
        header: "Email",
        editable: true,
        editType: "text",
        fillBehavior: "none",
        accessorFn: (row) => row.primaryEmail || DASH,
        width: 240,
        minWidth: 160,
        sortable: true,
        filterable: true,
      },
      {
        id: "company",
        header: "Company",
        editable: true,
        editType: "text",
        accessorFn: (row) => row.company || DASH,
        width: 160,
        minWidth: 100,
        sortable: true,
        filterable: true,
      },
      {
        id: "roles",
        header: "Roles",
        accessorFn: (row) => (row.roles.length ? row.roles.join(", ") : DASH),
        editable: true,
        editType: "text",
        editAccessorFn: (row) => row.roles,
        fillBehavior: "copy",
        renderEditor: ({ value, row, onChange, onCancel, onCommit }) => (
          <ChipSelect
            kind="role"
            // Fall back to row.roles: the printable-char edit path seeds `value`
            // with the typed character (a string), which must not wipe chips.
            value={Array.isArray(value) ? (value as string[]) : row.roles}
            vocab={vocab.roles}
            onChange={onChange}
            onCreateVocab={(item) => handleCreateVocab("role", item)}
            onCommit={onCommit}
            onCancel={onCancel}
            autoOpen
            seamless
          />
        ),
        cell: ({ row }) => renderChips(row.roles, roleIdx),
        width: 160,
        minWidth: 90,
        sortable: true,
        filterable: true,
        filterType: "multi-select",
        filterOptions: roleFilterOptions,
        filterValueFn: splitFilterValues,
      },
      {
        id: "tags",
        header: "Tags",
        accessorFn: (row) => (row.tags.length ? row.tags.join(", ") : DASH),
        editable: true,
        editType: "text",
        editAccessorFn: (row) => row.tags,
        fillBehavior: "copy",
        renderEditor: ({ value, row, onChange, onCancel, onCommit }) => (
          <ChipSelect
            kind="tag"
            // Fall back to row.tags for the printable-char edit path (see roles).
            value={Array.isArray(value) ? (value as string[]) : row.tags}
            vocab={vocab.tags}
            onChange={onChange}
            onCreateVocab={(item) => handleCreateVocab("tag", item)}
            onCommit={onCommit}
            onCancel={onCancel}
            autoOpen
            seamless
          />
        ),
        cell: ({ row }) => renderChips(row.tags, tagIdx),
        width: 180,
        minWidth: 100,
        sortable: true,
        filterable: true,
        filterType: "multi-select",
        filterOptions: tagFilterOptions,
        filterValueFn: splitFilterValues,
      },
      {
        id: "lists",
        header: "Lists",
        fillBehavior: "none",
        accessorFn: (row) => {
          const ls = listsByPerson.get(row.id);
          return ls?.length ? ls.map((l) => l.name).join(", ") : DASH;
        },
        cell: ({ row }) => {
          const ls = listsByPerson.get(row.id) ?? [];
          if (!ls.length) return <span className="opacity-70">{DASH}</span>;
          return (
            <div className="page-people__lists flex flex-wrap items-center gap-1">
              {ls.map((l) => (
                <span
                  key={l.id}
                  className="page-people__list-chip inline-flex items-center gap-1 rounded bg-foreground/10 px-1.5 py-0.5 leading-none"
                >
                  <ListIcon list={l} size={10} />
                  {l.name}
                </span>
              ))}
            </div>
          );
        },
        width: 160,
        minWidth: 90,
        sortable: true,
        filterable: true,
        filterType: "multi-select",
        filterOptions: listFilterOptions,
        filterValueFn: splitFilterValues,
      },
      {
        id: "nextstep",
        header: "Next step",
        fillBehavior: "none",
        accessorFn: (row) => row.nextStep ?? openTasks(row)[0]?.title ?? DASH,
        cell: ({ row }) => {
          const label = row.nextStep ?? openTasks(row)[0]?.title;
          return label ? (
            <span className="truncate">{label}</span>
          ) : (
            <span className="opacity-70">{DASH}</span>
          );
        },
        width: 150,
        minWidth: 90,
        sortable: false,
        filterable: true,
      },
      {
        id: "sources",
        header: "Sources",
        fillBehavior: "none",
        // Accessor holds the distinct source LABELS so the multi-select filter
        // and global search can match on them; the cell still renders icons.
        accessorFn: (row) => {
          const labels = Array.from(new Set(row.sources.map((s) => SOURCE_LABELS[s.type] ?? s.type)));
          return labels.length ? labels.join(", ") : DASH;
        },
        cell: ({ row }) => {
          const types = Array.from(new Set(row.sources.map((s) => s.type)));
          if (types.length === 0) return <span className="opacity-70">{DASH}</span>;
          return (
            <div className="page-people__sources flex items-center gap-1">
              {types.map((t) => {
                const Icon = SOURCE_ICON[t] ?? Globe;
                return (
                  <span key={t} title={SOURCE_LABELS[t] ?? t} className="inline-flex">
                    <Icon size={13} className="opacity-70" />
                  </span>
                );
              })}
            </div>
          );
        },
        width: 100,
        minWidth: 70,
        sortable: true,
        align: "left",
        filterable: true,
        filterType: "multi-select",
        filterOptions: sourceFilterOptions,
        filterValueFn: splitFilterValues,
      },
      {
        id: "updated",
        header: "Updated",
        fillBehavior: "none",
        // Sort by the raw timestamp; display an absolute date+time; filter by a
        // date range (accessor → YYYY-MM-DD via filterValueFn).
        accessorFn: (row) => row.updatedAt,
        cell: ({ value }) => formatDateTime(value as number | null),
        width: 170,
        minWidth: 120,
        sortable: true,
        align: "right",
        filterable: true,
        filterType: "date-range",
        filterValueFn: (v) => toYmd(Number(v) || 0),
      },
      {
        id: "actions",
        header: "",
        accessorFn: () => "",
        width: 44,
        minWidth: 44,
        sortable: false,
        filterable: false,
        cell: ({ row }) => (
          <div className="page-people__row-actions flex items-center justify-end gap-1">
            <button
              type="button"
              title="Delete"
              onClick={(e) => {
                e.stopPropagation();
                setPendingDelete(row);
              }}
              disabled={readOnly}
              className="page-people__action flex h-6 w-6 items-center justify-center rounded hover:bg-destructive/10"
            >
              <Trash2 size={13} className="opacity-70" />
            </button>
          </div>
        ),
      },
      ];
    },
    [openPerson, readOnly, vocab, handleCreateVocab, listsByPerson, roleFilterOptions, tagFilterOptions, sourceFilterOptions, listFilterOptions],
  );

  // Row context menu: Lists ▸ toggle submenu; in a list view, an explicit
  // confirmed "Remove from this list". Applies to the whole selection when the
  // clicked row is part of it.
  const contextMenuExtra = useCallback(
    ({ rowKey, selectedKeys: sel }: { rowKey: string | null; columnId: string; selectedKeys: Set<string> }): ContextMenuItem[] => {
      if (!rowKey) return [];
      if (readOnly) return [];
      const ids = sel.has(rowKey) && sel.size > 1 ? Array.from(sel) : [rowKey];
      const plural = ids.length > 1 ? ` ${ids.length} people` : "";
      const items: ContextMenuItem[] = [
        {
          label: "Lists",
          icon: List,
          onAction: () => {},
          children: lists.length
            ? lists.map((l) => ({
                label: l.name,
                checked: ids.every((id) => l.memberIds.includes(id)),
                onAction: () => toggleMembership(l.id, ids),
              }))
            : [{ label: "No lists yet", disabled: true, onAction: () => {} }],
        },
      ];
      if (activeList) {
        items.push({
          label: `Remove${plural} from this list`,
          icon: UserMinus,
          danger: true,
          onAction: () => setPendingRemove({ listId: activeList.id, ids }),
        });
      }
      return items;
    },
    [lists, activeList, toggleMembership, readOnly],
  );

  const statusLabel = peopleSyncStatus(directorySnapshot, syncing, outcome?.error);

  // Default display order: name ascending (case-insensitive). SmartTable
  // re-sorts in place once the user clicks a column header.
  const sortedPeople = useMemo(
    () =>
      [...people].sort((a, b) =>
        (a.name || a.primaryEmail || "").localeCompare(b.name || b.primaryEmail || "", undefined, {
          sensitivity: "base",
        }),
      ),
    [people],
  );

  // Rows for the mounted table: everyone, or the active list's members.
  const displayPeople = useMemo(() => {
    if (!activeList) return sortedPeople;
    const members = new Set(activeList.memberIds);
    return sortedPeople.filter((p) => members.has(p.id));
  }, [sortedPeople, activeList]);

  const selectedIds = useMemo(() => Array.from(selectedKeys), [selectedKeys]);

  // Bulk-actions selection bar (shown by SmartTable when rows are selected).
  const selectionBar =
    selectedKeys.size > 0 && !readOnly ? (
      <div className="page-people__bulk flex w-full items-center justify-between">
        <span className="page-people__bulk-count whitespace-nowrap opacity-70">
          {selectedKeys.size} selected
        </span>
        <div className="flex items-center gap-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="page-people__bulk-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded bg-foreground/[0.06] px-2.5 py-1 font-medium hover:bg-foreground/10 disabled:opacity-50"
                disabled={bulkBusy}
              >
                <List size={13} className="opacity-70" />
                Add to list
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {lists.length === 0 && (
                <DropdownMenuItem disabled>No lists yet</DropdownMenuItem>
              )}
              {lists.map((l) => (
                <DropdownMenuItem key={l.id} onClick={() => void addToList(l.id, selectedIds)}>
                  <span className="mr-2 inline-flex">
                    <ListIcon list={l} size={13} />
                  </span>
                  {l.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {activeList && (
            <button
              className="page-people__bulk-btn page-people__bulk-btn--remove inline-flex items-center gap-1.5 whitespace-nowrap rounded bg-destructive/10 px-2.5 py-1 font-medium text-destructive hover:bg-destructive/20 disabled:opacity-50"
              disabled={bulkBusy}
              onClick={() => setPendingRemove({ listId: activeList.id, ids: selectedIds })}
            >
              <UserMinus size={13} />
              Remove from list
            </button>
          )}
          {selectedKeys.size === 2 && (
            <button
              className="page-people__bulk-btn page-people__bulk-merge inline-flex items-center gap-1.5 whitespace-nowrap rounded bg-foreground/[0.06] px-2.5 py-1 font-medium hover:bg-foreground/10 disabled:opacity-50"
              disabled={bulkBusy}
              onClick={() => {
                const [aId, bId] = selectedIds;
                const a = people.find((p) => p.id === aId);
                const b = people.find((p) => p.id === bId);
                if (a && b) setMergePair({ a, b, reason: "Manual", key: pairKey(aId, bId) });
              }}
            >
              <Merge size={13} className="opacity-70" />
              Merge
            </button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="page-people__bulk-btn page-people__bulk-more inline-flex items-center gap-1.5 whitespace-nowrap rounded bg-foreground/[0.06] px-2.5 py-1 font-medium hover:bg-foreground/10 disabled:opacity-50"
                disabled={bulkBusy}
              >
                <MoreHorizontal size={13} className="opacity-70" />
                More
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuSub>
                <DropdownMenuSubTrigger disabled={vocab.roles.length === 0}>
                  Add role
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {vocab.roles.map((r) => (
                    <DropdownMenuItem
                      key={r.name}
                      onClick={() => bulkAddVocab("role", r.name, selectedIds)}
                    >
                      <span
                        className="mr-2 h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: r.color }}
                      />
                      {r.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger disabled={vocab.tags.length === 0}>
                  Add tag
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {vocab.tags.map((t) => (
                    <DropdownMenuItem
                      key={t.name}
                      onClick={() => bulkAddVocab("tag", t.name, selectedIds)}
                    >
                      <span
                        className="mr-2 h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: t.color }}
                      />
                      {t.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => setPendingBulkDelete(selectedIds)}
              >
                <Trash2 size={13} className="mr-2" />
                Delete {selectedKeys.size > 1 ? `${selectedKeys.size} people` : "person"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    ) : undefined;

  const panelPerson = !addingPerson && focusedId ? people.find((person) => person.id === focusedId) ?? null : null;
  const detailPanel = addingPerson || panelPerson ? (
    <div
      className="page-people__panel relative shrink-0 min-w-0 border-l-[0.5px] border-header-border bg-card"
      style={{ width: panelWidth }}
    >
      <ResizeHandle
        edge="left"
        className="page-people__resizer"
        role="separator"
        aria-orientation="vertical"
        title="Drag to resize"
        onMouseDown={startResize}
      />
      <PersonDetailPanel
        key={panelPerson ? `person:${panelPerson.id}` : "add"}
        ctx={ctx}
        person={panelPerson}
        readOnly={readOnly}
        onClose={addingPerson ? closeAdd : closePerson}
        onSave={handleSave}
        onNotesChange={handleNotesChange}
        onTasksChange={handleTasksChange}
        onNextStepChange={handleNextStepChange}
        onNoteAppend={handleNoteAppend}
        vocab={vocab}
        onCreateVocab={handleCreateVocab}
        lists={lists}
        onLocate={locateInTable}
      />
    </div>
  ) : null;

  return (
    <div className="page-people h-full flex flex-row bg-background">
      <PeopleNavRail
        view={view}
        lists={lists}
        peopleCount={people.length}
        canEdit={!readOnly && !!directorySnapshot}
        onSelectView={setView}
        onCreateList={openCreateList}
        onEditList={setEditingList}
        onDeleteList={setPendingListDelete}
      />
      <div className="page-people__main h-full min-w-0 flex-1 flex flex-col">
      {stateConflict && (
        <div className="shrink-0 flex items-center gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2" role="status">
          <span className="flex-1">The People directory changed in another view. Reload before saving this draft.</span>
          <Button size="sm" variant="outline" onClick={() => void reloadDirectory()}>Reload directory</Button>
        </div>
      )}
      {stateLoadError && directorySnapshot && !stateConflict && (
        <div className="shrink-0 flex items-center gap-3 border-b border-destructive/30 bg-destructive/5 px-4 py-2" role="alert">
          <span>{stateLoadError}</span>
        </div>
      )}
      {readOnly && directorySnapshot && (
        <div className="shrink-0 border-b-[0.5px] border-header-border bg-foreground/[0.03] px-4 py-2 text-foreground/70" role="status">
          This host can display the existing People directory, but it cannot safely save edits. Update RightPlace to enable editing.
        </div>
      )}
      {!directorySnapshot ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center text-foreground/70">
          {loading ? <Loader2 size={18} className="animate-spin" /> : (
            <div className="space-y-3" role="alert">
              <p>{stateLoadError ?? "People data could not be loaded."}</p>
              <Button size="sm" variant="outline" onClick={() => void reloadDirectory()}>
                Retry
              </Button>
            </div>
          )}
        </div>
      ) : dupsOpen ? (
        <DuplicatesView
          pairs={dupPairs}
          onBack={() => setDupsOpen(false)}
          onMergeRequest={setMergePair}
          onDismiss={handleDismissPair}
        />
      ) : (
        <>
            {/* Duplicate suggestions banner */}
            {dupPairs.length > 0 && !dupBannerHidden && (
              <div className="page-people__dup-banner flex shrink-0 items-center gap-2 border-b-[0.5px] border-header-border bg-primary/5 px-4 py-1.5">
                <span className="opacity-90">
                  {dupPairs.length} possible duplicate{dupPairs.length === 1 ? "" : "s"}
                </span>
                <button type="button" className="font-medium text-primary" onClick={() => setDupsOpen(true)}>
                  Review
                </button>
                <button
                  type="button"
                  className="ml-auto flex h-5 w-5 items-center justify-center rounded hover:bg-foreground/10"
                  onClick={() => setDupBannerHidden(true)}
                >
                  <X size={12} className="opacity-70" />
                </button>
              </div>
            )}

            {/* Table and person details */}
            <div className="page-people__body flex-1 min-h-0 flex">
              <div className="page-people__table flex-1 min-w-0" onClick={reopenPersonFromCell}>
        {ready ? (
        <SmartTable<Person>
          key={storageKey}
          data={displayPeople}
          columns={columns}
          rowKey="id"
          selectable
          onSelectionChange={setSelectedKeys}
          selectionBar={selectionBar}
          contextMenuExtra={contextMenuExtra}
          sortable
          filterable
          resizable
          searchable
          virtualized
          editable={!readOnly}
          enableFillHandle
          trackChanges={false}
          onCellEdit={handleCellEdit}
          rowHeight={32}
          fitParent
          borderless
          views
          controlledViews={tp.views}
          activeViewId={tp.activeViewId}
          onViewsChange={tp.onViewsChange}
          onActiveViewIdChange={tp.onActiveViewIdChange}
          initialActiveRange={tp.activeRange}
          scrollToRow={focusReq}
          onCellRangeChange={handleCellRangeChange}
          onActiveCellChange={handleActiveCell}
          initialScrollTop={tp.scrollTop}
          initialScrollLeft={tp.scrollLeft}
          onScrollChange={tp.onScrollChange}
          emptyMessage={
            activeList
              ? "This list is empty. Add people via the context menu, editor, or selection bar."
              : "No people yet. Add the first person to get started."
          }
          rowAnchor={(row) => ({
            type: "people.row",
            label: row.name || row.primaryEmail || "Person",
          })}
          toolbarRight={
            <div className="page-people__toolbar flex items-center gap-2">
              {editError && (
                <span className="page-people__edit-error text-destructive opacity-90" title={editError}>
                  {editError}
                </span>
              )}
              {statusLabel && (
                <span
                  className="page-people__sync-status opacity-70"
                  title={outcome?.error ?? undefined}
                >
                  {statusLabel}
                </span>
              )}
              <div className="page-people__sync-group flex items-center">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void doSync()}
                  disabled={readOnly || syncing || !directorySnapshot.syncConfig.selected.length}
                  className="page-people__sync-btn gap-1.5 rounded-r-none"
                >
                  {syncing ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  Sync
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      title="Import / Export"
                      disabled={readOnly}
                      className="page-people__sync-more inline-flex h-[22px] shrink-0 items-center justify-center rounded rounded-l-none border border-l-0 border-border bg-background px-1 hover:bg-accent"
                    >
                      <ChevronDown size={13} className="opacity-70" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setImportOpen(true)} disabled={readOnly}>
                      <Upload size={13} className="mr-2 opacity-70" />
                      Import
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setExportOpen(true)}
                      disabled={people.length === 0}
                    >
                      <Download size={13} className="mr-2 opacity-70" />
                      Export
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <Button size="sm" onClick={openAdd} disabled={readOnly} className="page-people__add gap-1.5">
                <Plus size={14} />
                Add
              </Button>
            </div>
          }
          showFooter
          showFooterStats
        />
        ) : (
          <div className="flex h-full items-center justify-center text-foreground/70">
            <Loader2 size={18} className="animate-spin opacity-70" />
          </div>
        )}
              </div>

              {detailPanel}
            </div>
          </>
      )}
      </div>

      {/* Import people (toolbar) */}
      {importOpen && (
        <ImportWizard people={people} lists={lists} onClose={() => setImportOpen(false)} onImport={handleImport} />
      )}

      {/* Merge two people (duplicates review / selection bar) */}
      {mergePair && (
        <MergeModal a={mergePair.a} b={mergePair.b} onMerge={handleMerge} onClose={() => setMergePair(null)} />
      )}

      {/* Export people (toolbar) */}
      {exportOpen && (
        <ExportModal
          allPeople={people}
          viewPeople={displayPeople}
          selectedPeople={people.filter((p) => selectedKeys.has(p.id))}
          viewLabel={activeList?.name ?? null}
          listNamesById={listNamesById}
          onClose={() => setExportOpen(false)}
          onExported={handleExported}
        />
      )}

      {/* Create list from the applet-local navigation rail */}
      {createListOpen && (
        <CreateListModal
          people={people}
          vocab={vocab}
          sourceLabels={SOURCE_LABELS}
          views={view === "all" ? tp.views : createListViews}
          columns={columns}
          onClose={() => setCreateListOpen(false)}
          onCreate={handleCreateList}
        />
      )}

      {/* Edit list — name, icon and color */}
      {editingList && (
        <EditListModal
          list={editingList}
          onClose={() => setEditingList(null)}
          onSave={handleEditList}
        />
      )}

      {/* Delete list confirmation */}
      {pendingListDelete && (
        <ConfirmDialog
          title="Delete list"
          message={
            <>
              Delete <strong>{pendingListDelete.name}</strong>? People in the list are not
              deleted.
            </>
          }
          confirmLabel="Delete"
          confirmIcon={<Trash2 size={14} />}
          busy={bulkBusy}
          onCancel={() => setPendingListDelete(null)}
          onConfirm={() => void handleDeleteList()}
        />
      )}

      {/* Remove-from-list confirmation (context menu / selection bar) */}
      {pendingRemove && (
        <ConfirmDialog
          title="Remove from list"
          message={
            <>
              Remove{" "}
              <strong>
                {pendingRemove.ids.length === 1
                  ? people.find((p) => p.id === pendingRemove.ids[0])?.name || "this person"
                  : `${pendingRemove.ids.length} people`}
              </strong>{" "}
              from{" "}
              <strong>
                {lists.find((l) => l.id === pendingRemove.listId)?.name ?? "this list"}
              </strong>
              ? They stay in All People.
            </>
          }
          confirmLabel="Remove"
          confirmIcon={<UserMinus size={14} />}
          busy={bulkBusy}
          onCancel={() => setPendingRemove(null)}
          onConfirm={() => void handleRemoveFromList()}
        />
      )}

      {/* Bulk person-delete confirmation (selection bar → More) */}
      {pendingBulkDelete && (
        <ConfirmDialog
          title="Delete people"
          message={
            <>
              Delete{" "}
              <strong>
                {pendingBulkDelete.length === 1
                  ? people.find((p) => p.id === pendingBulkDelete[0])?.name || "this person"
                  : `${pendingBulkDelete.length} people`}
              </strong>
              ? This cannot be undone.
            </>
          }
          confirmLabel="Delete"
          confirmIcon={<Trash2 size={14} />}
          busy={bulkBusy}
          onCancel={() => setPendingBulkDelete(null)}
          onConfirm={() => void handleBulkDelete()}
        />
      )}

      {/* Delete confirmation */}
      {pendingDelete &&
        createPortal(
          <div className="page-people__confirm fixed inset-0 z-[101] flex items-center justify-center">
            <div
              className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
              onClick={deleting ? undefined : () => setPendingDelete(null)}
            />
            <div
              className="relative w-full max-w-[400px] rounded-xl border border-border/40 bg-background shadow-sm"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4">
                <h2 className="font-semibold tracking-tight">Delete person</h2>
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  disabled={deleting}
                  className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-foreground/5"
                >
                  <X size={14} className="opacity-70" />
                </button>
              </div>
              <div className="px-5 pb-1">
                <p className="opacity-70">
                  Delete <strong>{pendingDelete.name || "this person"}</strong>? This cannot be
                  undone.
                </p>
              </div>
              <div className="flex gap-2 px-5 py-4">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => setPendingDelete(null)}
                  disabled={deleting}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="lg"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="flex-1"
                >
                  {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                  Delete
                </Button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
