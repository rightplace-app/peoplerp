// Source adapter interface + cross-applet call helpers.
//
// Each adapter knows how to (a) enumerate its selectable source resources
// (email accounts / WP sites / stores) and (b) fetch + normalize records from
// one resource. Records are normalized to a common shape keyed on `email`.

import type { AppletCtx } from "@rightplace/applet-sdk/v2";

/** A selectable unit within a source (one email account / WP site / store). */
export interface SourceResource {
  resourceId: string;
  label: string;
  /**
   * For tree-shaped sources: the `resourceId` of the parent node this row
   * nests under (e.g. a newsletter category nests under its list's "All
   * subscribers" node). Undefined = top-level within the source type.
   */
  parentId?: string;
}

/** A source record normalized to the People shape; `email` is the match key. */
export interface NormalizedRecord {
  /** Id of the record in the source. */
  externalId: string;
  email: string | null;
  name?: string;
  phone?: string;
  company?: string;
  /** The source's own record, kept verbatim in the SourceLink snapshot. */
  raw: Record<string, unknown>;
  /**
   * Canonical resource id for SourceLink identity. Dedupes multiple selection
   * paths that resolve to the same underlying record — e.g. a newsletter
   * subscriber pulled via both "All subscribers" and a category. Defaults to
   * the fetch resourceId when omitted.
   */
  linkResourceId?: string;
}

export interface SourceAdapter {
  /** Stable type id, also the SourceLink/SyncConfig key prefix. */
  type: string;
  label: string;
  /** lucide icon name, resolved client-side. */
  icon: string;
  listResources(ctx: AppletCtx): Promise<SourceResource[]>;
  fetch(ctx: AppletCtx, resourceId: string): Promise<NormalizedRecord[]>;
}

/**
 * Call another applet's method from this frontend applet. A framed page may call
 * only People's own methods, so the call goes through `@rightplace/people.callSource`,
 * which forwards `name` and `args` unchanged to a method declared in the manifest's
 * `uses` (scopes email:read / projectDb:read / resources:read). Throws if the target
 * applet isn't installed.
 */
export async function callMethod<T = unknown>(
  ctx: AppletCtx,
  name: string,
  args: unknown,
): Promise<T> {
  const methods = ctx.methods as unknown as
    | Record<string, ((a: unknown) => Promise<unknown>) | undefined>
    | undefined;
  const fn = methods?.["@rightplace/people.callSource"];
  if (typeof fn !== "function") {
    throw new Error(`${name} unavailable (source applet not installed?)`);
  }
  return (await fn({ method: name, params: args })) as T;
}

interface RawResource {
  id?: unknown;
  name?: unknown;
  resource_type?: unknown;
}

/** Enumerate installed resources of a given type via `ctx.sdk.resources`. */
export async function listResourcesOfType(
  ctx: AppletCtx,
  type: string,
  labelPrefix: string,
): Promise<SourceResource[]> {
  const res = (ctx.sdk as unknown as {
    resources?: {
      listByType?: (t: string) => Promise<RawResource[]>;
      list?: (projectId?: string) => Promise<RawResource[]>;
    };
  }).resources;
  if (!res) throw new Error("Resource listing unavailable — host pre-dates ctx.sdk.resources");
  if (typeof res.listByType !== "function") {
    throw new Error("Resource listing unavailable — host pre-dates resources.listByType");
  }
  const rows = await res.listByType(type);
  return (rows || [])
    .filter((r) => r && r.id != null)
    .map((r) => {
      const id = String(r.id);
      const name = typeof r.name === "string" && r.name ? r.name : id;
      return { resourceId: id, label: `${labelPrefix} · ${name}` };
    });
}

/** Lowercased, trimmed email, or null. */
export function emailKey(email: string | null | undefined): string | null {
  const e = (email ?? "").trim().toLowerCase();
  return e || null;
}

export function joinName(...parts: (string | null | undefined)[]): string | undefined {
  const s = parts.map((p) => (p ?? "").trim()).filter(Boolean).join(" ");
  return s || undefined;
}
