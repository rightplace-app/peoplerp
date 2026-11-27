// Account-wide People directory state. The ordinary People resource is a
// placement for this directory, not an owner of separate People records.
// Keep legacy scope keys and empty dimensions so existing directory rows are
// reused and removing a placement cannot delete them.

import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import type { Person, PeopleList, SyncConfig } from "../types.js";
import { normalizePerson, normalizeList } from "../types.js";
import type { Vocab } from "./vocab.js";
import { EMPTY_VOCAB } from "./vocab.js";

const STORE_KEY = "people";
const LISTS_KEY = "lists";
const SYNC_KEY = "syncConfig";
const VOCAB_KEY = "vocab";
const SETTINGS_CATEGORY_KEY = "settingsCategory";

const PEOPLE_STATE_KEYS = [STORE_KEY, LISTS_KEY, SYNC_KEY, VOCAB_KEY, "dupDismissed"] as const;
type PeopleStateKey = (typeof PEOPLE_STATE_KEYS)[number];

const GLOBAL_SCOPE = {
  placeId: "",
  paneId: "",
  tabId: "",
  resourceId: "",
  projectId: "",
} as const;

export interface PeopleStoreSnapshot {
  session: { accountUuid: string; generation: number } | null;
  raw: Record<PeopleStateKey, string | null>;
  people: Person[];
  lists: PeopleList[];
  syncConfig: SyncConfig;
  vocab: Vocab;
  dismissedPairs: Set<string>;
  readOnly: boolean;
}

export type PeopleStoreUpdates = Partial<Pick<
  PeopleStoreSnapshot,
  "people" | "lists" | "syncConfig" | "vocab" | "dismissedPairs"
>>;

function parseJson(raw: string | null, key: string): unknown {
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`Saved People data for ${key} is malformed. It was left unchanged.`);
  }
}

function parsePeople(raw: string | null): Person[] {
  const value = parseJson(raw, STORE_KEY);
  if (value == null) return [];
  if (!Array.isArray(value) || value.some((person) => !person || typeof person.id !== "string" || !person.id)) {
    throw new Error("Saved People directory data is invalid. It was left unchanged.");
  }
  return value.map((person) => normalizePerson(person));
}

function parseLists(raw: string | null): PeopleList[] {
  const value = parseJson(raw, LISTS_KEY);
  if (value == null) return [];
  if (!Array.isArray(value) || value.some((list) => !list || typeof list.id !== "string" || !list.id)) {
    throw new Error("Saved People list data is invalid. It was left unchanged.");
  }
  return value.map((list) => normalizeList(list));
}

function parseSyncConfig(raw: string | null): SyncConfig {
  const value = parseJson(raw, SYNC_KEY);
  if (value == null) return { selected: [], lastSyncedAt: null };
  if (typeof value !== "object" || Array.isArray(value) || !Array.isArray((value as SyncConfig).selected)) {
    throw new Error("Saved People sync settings are invalid. They were left unchanged.");
  }
  const parsed = value as Partial<SyncConfig>;
  if (!parsed.selected!.every((item) => typeof item === "string")) {
    throw new Error("Saved People sync settings are invalid. They were left unchanged.");
  }
  return {
    ...parsed,
    selected: parsed.selected!,
    lastSyncedAt: typeof parsed.lastSyncedAt === "number" ? parsed.lastSyncedAt : null,
  };
}

function parseVocab(raw: string | null): Vocab {
  const value = parseJson(raw, VOCAB_KEY);
  if (value == null) return EMPTY_VOCAB;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Saved People vocabulary is invalid. It was left unchanged.");
  }
  const parsed = value as Partial<Vocab> & Record<string, unknown>;
  const clean = (items: unknown): Vocab["roles"] => {
    if (items == null) return [];
    if (!Array.isArray(items) || items.some((item) => !item || typeof item.name !== "string" || typeof item.color !== "string")) {
      throw new Error("Saved People vocabulary is invalid. It was left unchanged.");
    }
    return items as Vocab["roles"];
  };
  return { ...parsed, roles: clean(parsed.roles), tags: clean(parsed.tags) } as Vocab;
}

function parseDismissedPairs(raw: string | null): Set<string> {
  const value = parseJson(raw, "dupDismissed");
  if (value == null) return new Set();
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error("Saved People duplicate-review data is invalid. It was left unchanged.");
  }
  return new Set(value as string[]);
}

/** Read legacy global People keys together and bind later writes to this account generation. */
export async function loadPeopleStoreSnapshot(ctx: AppletCtx): Promise<PeopleStoreSnapshot> {
  const state = ctx.sdk.appletState;
  if (!state) throw new Error("People store unavailable — this host does not provide Applet State.");

  let raw: Record<PeopleStateKey, string | null>;
  let session: PeopleStoreSnapshot["session"] = null;
  const snapshot = await state.snapshot?.({ ...GLOBAL_SCOPE, scopeKeys: [...PEOPLE_STATE_KEYS] });
  if (snapshot) {
    session = snapshot.session;
    raw = Object.fromEntries(PEOPLE_STATE_KEYS.map((key) => [key, snapshot.values[key] ?? null])) as Record<PeopleStateKey, string | null>;
  } else {
    const values = await Promise.all(PEOPLE_STATE_KEYS.map((key) => state.get({ ...GLOBAL_SCOPE, scopeKey: key })));
    raw = Object.fromEntries(PEOPLE_STATE_KEYS.map((key, index) => [key, values[index]])) as Record<PeopleStateKey, string | null>;
  }

  const people = parsePeople(raw.people);
  const lists = parseLists(raw.lists);
  const syncConfig = parseSyncConfig(raw.syncConfig);
  const vocab = parseVocab(raw.vocab);
  const dismissedPairs = parseDismissedPairs(raw.dupDismissed);
  return {
    session,
    raw,
    people,
    lists,
    syncConfig,
    vocab,
    dismissedPairs,
    readOnly: !session || typeof state.compareAndSet !== "function",
  };
}

/** Commit a People-owned state batch without retagging its account-global rows. */
export async function compareAndSetPeopleStore(
  ctx: AppletCtx,
  snapshot: PeopleStoreSnapshot,
  updates: PeopleStoreUpdates,
): Promise<PeopleStoreSnapshot | null> {
  const state = ctx.sdk.appletState;
  if (!state?.compareAndSet || !snapshot.session) {
    throw new Error("People editing requires a host with account-bound Applet State updates.");
  }
  const changes = Object.entries(updates).map(([key, value]) => {
    const stateKey = key === "dismissedPairs" ? "dupDismissed" : key as PeopleStateKey;
    const valueJson = key === "dismissedPairs"
      ? JSON.stringify([...(value as Set<string>)])
      : JSON.stringify(value);
    return {
      scopeKey: stateKey,
      expectedValueJson: snapshot.raw[stateKey],
      valueJson,
    };
  });
  if (changes.length === 0) return snapshot;

  const committed = await state.compareAndSet({
    ...GLOBAL_SCOPE,
    session: snapshot.session,
    changes,
  });
  if (!committed) return null;

  const nextRaw = { ...snapshot.raw };
  const next: PeopleStoreSnapshot = { ...snapshot, raw: nextRaw };
  for (const [key, value] of Object.entries(updates)) {
    const stateKey = key === "dismissedPairs" ? "dupDismissed" : key as PeopleStateKey;
    nextRaw[stateKey] = key === "dismissedPairs"
      ? JSON.stringify([...(value as Set<string>)])
      : JSON.stringify(value);
    if (key === "people") next.people = value as Person[];
    else if (key === "lists") next.lists = value as PeopleList[];
    else if (key === "syncConfig") next.syncConfig = value as SyncConfig;
    else if (key === "vocab") next.vocab = value as Vocab;
    else if (key === "dismissedPairs") next.dismissedPairs = new Set(value as Set<string>);
  }
  return next;
}

export type SettingsCategory = "sync" | "roles-tags";

export async function loadSettingsCategory(ctx: AppletCtx): Promise<SettingsCategory> {
  if (!ctx.sdk.appletState) return "sync";
  const raw = await ctx.sdk.appletState.get({ ...GLOBAL_SCOPE, scopeKey: SETTINGS_CATEGORY_KEY });
  return raw === "roles-tags" ? "roles-tags" : "sync";
}

export async function saveSettingsCategory(ctx: AppletCtx, cat: SettingsCategory): Promise<void> {
  if (!ctx.sdk.appletState) return;
  await ctx.sdk.appletState.set({ ...GLOBAL_SCOPE, scopeKey: SETTINGS_CATEGORY_KEY, valueJson: cat });
}

const DUP_DISMISSED_KEY = "dupDismissed";

