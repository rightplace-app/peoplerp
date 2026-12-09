// Frontend sync engine. Pulls records from the selected source resources,
// matches them to existing people by email, attaches/updates a SourceLink, and
// fills only empty (unlocked) canonical fields. Import-only, one-way.

import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import type { Person, SourceLink, SyncConfig } from "../types.js";
import { emptyPerson } from "../types.js";
import { ADAPTERS } from "../sources/adapters.js";
import { emailKey, type NormalizedRecord } from "../sources/types.js";
import { indexByEmail, fillBlanks } from "./personMerge.js";

export interface SyncStats {
  /** Source resources successfully fetched. */
  sourcesRun: number;
  created: number;
  updated: number;
  recordsSeen: number;
  skippedNoEmail: number;
  errors: { source: string; message: string }[];
}

function newId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `p_${Date.now()}_${Math.round(performance.now())}`;
}

function buildLink(
  type: string,
  resourceId: string,
  resourceLabel: string,
  rec: NormalizedRecord,
  email: string,
  now: number,
): SourceLink {
  // Canonical id dedupes selection paths that resolve to the same record
  // (e.g. a newsletter subscriber pulled via both "All" and a category).
  const linkResId = rec.linkResourceId ?? resourceId;
  return {
    key: `${type}:${linkResId}:${rec.externalId}`,
    type,
    resourceLabel,
    resourceId: linkResId,
    externalId: rec.externalId,
    email,
    snapshot: { name: rec.name ?? null, phone: rec.phone ?? null, company: rec.company ?? null },
    syncedAt: now,
  };
}

/** Returns true only when a NEW source link is added (re-syncing an existing
 *  link refreshes its snapshot/syncedAt but is not a person-level change). */
function upsertLink(person: Person, link: SourceLink): boolean {
  const i = person.sources.findIndex((s) => s.key === link.key);
  if (i >= 0) {
    person.sources[i] = link;
    return false;
  }
  person.sources.push(link);
  return true;
}

export async function runSync(
  ctx: AppletCtx,
  people: Person[],
  config: SyncConfig,
): Promise<{ people: Person[]; stats: SyncStats; staleSelections: string[] }> {
  const now = Date.now();
  // Work on clones so callers can diff / discard on failure.
  const working: Person[] = people.map((p) => ({
    ...p,
    emails: [...p.emails],
    tags: [...p.tags],
    lockedFields: [...p.lockedFields],
    sources: p.sources.map((s) => ({ ...s })),
  }));
  const index = indexByEmail(working);
  const createdIds = new Set<string>();
  const updatedIds = new Set<string>();
  const staleSelections: string[] = [];
  const stats: SyncStats = {
    sourcesRun: 0,
    created: 0,
    updated: 0,
    recordsSeen: 0,
    skippedNoEmail: 0,
    errors: [],
  };

  for (const adapter of ADAPTERS) {
    const prefix = `${adapter.type}:`;
    const selectedIds = config.selected
      .filter((k) => k.startsWith(prefix))
      .map((k) => k.slice(prefix.length));
    if (selectedIds.length === 0) continue;

    let resources;
    try {
      resources = await adapter.listResources(ctx);
    } catch (e) {
      stats.errors.push({ source: adapter.label, message: String(e) });
      continue;
    }
    const labelById = new Map(resources.map((r) => [r.resourceId, r.label]));
    const availableIds = new Set(labelById.keys());

    for (const resourceId of selectedIds) {
      if (!availableIds.has(resourceId)) {
        staleSelections.push(`${adapter.type}:${resourceId}`);
        continue;
      }
      const resourceLabel = labelById.get(resourceId) ?? adapter.label;
      let records: NormalizedRecord[];
      try {
        records = await adapter.fetch(ctx, resourceId);
      } catch (e) {
        stats.errors.push({ source: resourceLabel, message: String(e) });
        continue;
      }
      stats.sourcesRun++;

      for (const rec of records) {
        stats.recordsSeen++;
        const email = emailKey(rec.email);
        if (!email) {
          stats.skippedNoEmail++;
          continue;
        }
        const link = buildLink(adapter.type, resourceId, resourceLabel, rec, email, now);
        const existing = index.get(email);
        if (existing) {
          // Refresh provenance always, but only bump `updatedAt` (and count it
          // as an update) when the person's own data actually changed.
          const linkAdded = upsertLink(existing, link);
          const filled = fillBlanks(existing, rec);
          if (linkAdded || filled) {
            existing.updatedAt = now;
            updatedIds.add(existing.id);
          }
        } else {
          const person: Person = {
            ...emptyPerson(),
            id: newId(),
            name: rec.name ?? "",
            primaryEmail: email,
            phone: rec.phone ?? null,
            company: rec.company ?? null,
            source: `import:${adapter.type}`,
            sources: [link],
            createdAt: now,
            updatedAt: now,
          };
          working.push(person);
          index.set(email, person);
          createdIds.add(person.id);
        }
      }
    }
  }

  stats.created = createdIds.size;
  stats.updated = updatedIds.size;
  return { people: working, stats, staleSelections };
}
