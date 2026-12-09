// Person — the core entity of the People applet.
//
// Stored app-global as a single JSON blob in `appcache.db::applet_state`
// (keyed by appletId with empty resource/project dims), read/written via
// `ctx.sdk.appletState` from the frontend. See `lib/peopleStore.ts`.

/** One imported origin of a person, kept after import (requirement #2). */
export interface SourceLink {
  /** `${type}:${resourceId}:${externalId}` — stable; dedupes re-syncs. */
  key: string;
  /** Adapter type, e.g. "email" | "wp-users" | "shopify-customers" | "surecart". */
  type: string;
  /** Human label, e.g. "WordPress · Site A", "Email · you@acme.com". */
  resourceLabel: string;
  /** Owning source resource (account id / WP site id / store id). */
  resourceId: string;
  /** Id of the record in the source (WP user ID, Shopify customer id, …). */
  externalId: string;
  email: string | null;
  /** The source's own values at last sync. */
  snapshot: Record<string, unknown>;
  /** Epoch ms. */
  syncedAt: number;
}

/** One timestamped note on a person (Phase 1). Plain text v1. */
export interface NoteEntry {
  id: string;
  body: string;
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
}

/** A follow-up task on a person (Phase 2). Date, optionally with a time. */
export interface Task {
  id: string;
  title: string;
  /** Due epoch ms — local-midnight when `dueHasTime` is falsy, else the exact
   *  time-of-day. Null for no due date. */
  due: number | null;
  /** When true, `due` carries a specific time-of-day (render date + time). */
  dueHasTime?: boolean;
  done: boolean;
  doneAt: number | null;
  createdAt: number;
  updatedAt: number;
}

/** Done tasks older than this are pruned on load (kept bounded). */
const DONE_TASK_RETENTION_MS = 30 * 86400000;

export interface Person {
  id: string;
  name: string;
  /** Canonical email; null when unknown. */
  primaryEmail: string | null;
  /** Additional emails beyond the primary. */
  emails: string[];
  phone: string | null;
  company: string | null;
  /** Roles (multi-value). Rendered as colored chips when in the vocabulary. */
  roles: string[];
  tags: string[];
  /** Timestamped notes, newest-first is not guaranteed — sort on read. */
  notes: NoteEntry[];
  /** Follow-up tasks (Phase 2). */
  tasks: Task[];
  /** The single "next action" for this person (OnePageCRM model). */
  nextStep: string | null;
  avatarUrl: string | null;
  /** Provenance of the record itself: "manual" | "import:<type>". */
  source: string;
  /** Canonical fields the user edited — sync never overwrites these. */
  lockedFields: string[];
  /** Every imported origin (requirement #2). */
  sources: SourceLink[];
  /** Epoch ms. */
  createdAt: number;
  /** Epoch ms. */
  updatedAt: number;
}

/** A named, static collection of people (spec 2026-07-01-people-lists). */
export interface PeopleList {
  id: string;
  name: string;
  /** Icon name from `lib/listIconData.ts` (subset of the host ICON_MAP). */
  icon: string | null;
  /** Icon/accent color (hex from COLOR_PRESETS). */
  color: string | null;
  /** Static membership — creation filters only seed; Person is untouched. */
  memberIds: string[];
  createdAt: number;
  updatedAt: number;
}

/** Backfill defaults on a list loaded from an older store shape. */
export function normalizeList(l: Partial<PeopleList> & { id: string }): PeopleList {
  return {
    id: l.id,
    name: typeof l.name === "string" ? l.name : "",
    icon: typeof l.icon === "string" ? l.icon : null,
    color: typeof l.color === "string" ? l.color : null,
    memberIds: Array.isArray(l.memberIds) ? l.memberIds.map(String) : [],
    createdAt: typeof l.createdAt === "number" ? l.createdAt : 0,
    updatedAt: typeof l.updatedAt === "number" ? l.updatedAt : 0,
  };
}

/** Persisted (app-global) selection of which source resources to sync. */
export interface SyncConfig {
  /** Selected `${type}:${resourceId}` keys. */
  selected: string[];
  /** Epoch ms of the last successful sync, or null. */
  lastSyncedAt: number | null;
}

/** A blank person for the Add form. */
export function emptyPerson(): Person {
  return {
    id: "",
    name: "",
    primaryEmail: null,
    emails: [],
    phone: null,
    company: null,
    roles: [],
    tags: [],
    notes: [],
    tasks: [],
    nextStep: null,
    avatarUrl: null,
    source: "manual",
    lockedFields: [],
    sources: [],
    createdAt: 0,
    updatedAt: 0,
  };
}

/** Backfill defaults on a person loaded from an older store shape. */
export function normalizePerson(p: Partial<Person> & { id: string }): Person {
  return {
    ...emptyPerson(),
    ...p,
    emails: Array.isArray(p.emails) ? p.emails : [],
    roles: Array.isArray(p.roles)
      ? p.roles
      : typeof (p as { role?: unknown }).role === "string" &&
          ((p as { role?: unknown }).role as string).trim()
        ? [((p as { role?: unknown }).role as string).trim()]
        : [],
    tags: Array.isArray(p.tags) ? p.tags : [],
    notes: Array.isArray(p.notes)
      ? (p.notes as NoteEntry[]).filter(
          (n) => n && typeof n.id === "string" && typeof n.body === "string",
        )
      : typeof (p as { notes?: unknown }).notes === "string" &&
          ((p as { notes?: unknown }).notes as string).trim()
        ? [
            {
              id:
                typeof crypto !== "undefined" && crypto.randomUUID
                  ? crypto.randomUUID()
                  : `n_${Date.now()}`,
              body: (p as { notes?: unknown }).notes as string,
              createdAt: typeof p.updatedAt === "number" ? p.updatedAt : Date.now(),
              updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : Date.now(),
            },
          ]
        : [],
    tasks: Array.isArray(p.tasks)
      ? (p.tasks as Task[]).filter(
          (t) =>
            t &&
            typeof t.id === "string" &&
            typeof t.title === "string" &&
            !(t.done && typeof t.doneAt === "number" && Date.now() - t.doneAt > DONE_TASK_RETENTION_MS),
        )
      : [],
    nextStep:
      typeof (p as { nextStep?: unknown }).nextStep === "string"
        ? ((p as { nextStep?: string }).nextStep as string)
        : null,
    lockedFields: Array.isArray(p.lockedFields) ? p.lockedFields : [],
    sources: Array.isArray(p.sources) ? p.sources : [],
  };
}
