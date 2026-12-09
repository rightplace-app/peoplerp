// The shipped source adapters. Each mirrors the owning applet's real method
// contract (verified 2026-06-30). Adding a source later = one more adapter.

import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import type { SourceAdapter, SourceResource, NormalizedRecord } from "./types.js";
import { callMethod, listResourcesOfType, joinName } from "./types.js";

/**
 * Active plugin dir-slugs for a WordPress site, read from the local wp_content
 * cache (`cmd_wp_content_list` — same source the sidebar uses to gate
 * plugin-bound sub-applets). Fail-closed: a plugin-gated source stays hidden
 * until the plugin is confirmed active. Lookup failures propagate so sync can
 * preserve saved selections instead of misclassifying them as deleted.
 */
async function activePluginSlugs(ctx: AppletCtx, resourceId: string): Promise<Set<string>> {
  const slugs = new Set<string>();
  const rows = await callMethod<Record<string, unknown>[]>(
    ctx,
    "@rightplace/wp-core.wpContentList",
    { resourceId, originTable: "wp_plugins" },
  );
  for (const r of rows || []) {
    if (String(r.status ?? "") !== "active") continue;
    const dir = String(r.slug ?? r.plugin_file ?? "").split("/")[0];
    if (dir) slugs.add(dir);
  }
  return slugs;
}

/** WordPress site resources that have a given plugin active. */
async function sitesWithPlugin(
  ctx: AppletCtx,
  labelPrefix: string,
  pluginSlug: string,
): Promise<SourceResource[]> {
  const sites = await listResourcesOfType(ctx, "wordpress", labelPrefix);
  const checked = await Promise.all(
    sites.map(async (s) => ((await activePluginSlugs(ctx, s.resourceId)).has(pluginSlug) ? s : null)),
  );
  return checked.filter((s): s is SourceResource => s !== null);
}

// ── Email contacts (@rightplace/email) ────────────────────────────────────────
// Resources = email accounts (listAccounts → integer id). Records = listContacts.
interface EmailAccount { id: number; email: string; displayName?: string | null }
interface EmailContact { id: number; accountId: number; email: string; name?: string | null }
const EMAIL_CONTACT_PAGE_SIZE = 200;

export const emailAdapter: SourceAdapter = {
  type: "email",
  label: "Email",
  icon: "Mail",
  async listResources(ctx) {
    const accounts = await callMethod<EmailAccount[]>(ctx, "@rightplace/email.listAccounts", {});
    return (accounts || []).map((a) => ({
      resourceId: String(a.id),
      label: `Email · ${a.email}`,
    }));
  },
  async fetch(ctx, resourceId) {
    const accountId = Number(resourceId);
    const rows: EmailContact[] = [];
    for (let offset = 0; ; offset += EMAIL_CONTACT_PAGE_SIZE) {
      const page = await callMethod<EmailContact[]>(ctx, "@rightplace/email.listContacts", {
        accountId,
        limit: EMAIL_CONTACT_PAGE_SIZE,
        offset,
      });
      rows.push(...(page || []));
      if (!page || page.length < EMAIL_CONTACT_PAGE_SIZE) break;
    }
    return rows.map((c) => ({
      externalId: String(c.id),
      email: c.email ?? null,
      name: c.name ?? undefined,
      raw: c as unknown as Record<string, unknown>,
    }));
  },
};

// ── WordPress users (@rightplace/wp-users) ────────────────────────────────────
// Resources = WordPress site resources. listUsers → { data: { users: [...] } }.
interface WpUser {
  ID: number;
  user_email?: string | null;
  display_name?: string | null;
}

export const wpUsersAdapter: SourceAdapter = {
  type: "wp-users",
  label: "WordPress users",
  icon: "Globe",
  listResources(ctx) {
    return listResourcesOfType(ctx, "wordpress", "WordPress");
  },
  async fetch(ctx, resourceId) {
    const env = await callMethod<{ data?: { users?: WpUser[] } }>(
      ctx,
      "@rightplace/wp-users.listUsers",
      { resourceId, limit: 500 },
    );
    const users = env?.data?.users ?? [];
    return users.map((u) => ({
      externalId: String(u.ID),
      email: u.user_email ?? null,
      name: u.display_name ?? undefined,
      raw: u as unknown as Record<string, unknown>,
    }));
  },
};

// ── WooCommerce customers (@rightplace/wp-users, role=customer) ───────────────
// WooCommerce registered customers are WP users with the `customer` role, so we
// reuse wp-users.listUsers with a role filter. (Guest checkouts without an
// account aren't WP users and aren't included.)
export const wooCustomersAdapter: SourceAdapter = {
  type: "woo-customers",
  label: "WooCommerce customers",
  icon: "ShoppingCart",
  listResources(ctx) {
    return sitesWithPlugin(ctx, "WooCommerce", "woocommerce");
  },
  async fetch(ctx, resourceId) {
    const env = await callMethod<{ data?: { users?: WpUser[] } }>(
      ctx,
      "@rightplace/wp-users.listUsers",
      { resourceId, role: "customer", limit: 500 },
    );
    const users = env?.data?.users ?? [];
    return users.map((u) => ({
      externalId: String(u.ID),
      email: u.user_email ?? null,
      name: u.display_name ?? undefined,
      raw: u as unknown as Record<string, unknown>,
    }));
  },
};

// ── Shopify customers (@rightplace/shopify-customers) ─────────────────────────
// Resources = Shopify store resources. listCustomers → { customers: [...] }.
interface ShopifyCustomer {
  id: number | string;
  email?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  phone?: string | null;
}

export const shopifyCustomersAdapter: SourceAdapter = {
  type: "shopify-customers",
  label: "Shopify customers",
  icon: "ShoppingBag",
  listResources(ctx) {
    return listResourcesOfType(ctx, "shopify", "Shopify");
  },
  async fetch(ctx, resourceId) {
    const res = await callMethod<{ customers?: ShopifyCustomer[] }>(
      ctx,
      "@rightplace/shopify-customers.listCustomers",
      { resourceId, limit: 250 },
    );
    const customers = res?.customers ?? [];
    return customers.map((c) => ({
      externalId: String(c.id),
      email: c.email ?? null,
      name: joinName(c.first_name, c.last_name),
      phone: c.phone ?? undefined,
      raw: c as unknown as Record<string, unknown>,
    }));
  },
};

// ── SureCart customers (@rightplace/wp-surecart) ──────────────────────────────
// SureCart rides on a WordPress resource. listCustomers → array of customers.
interface SureCartCustomer {
  id: string;
  email?: string | null;
  name?: string | null;
}

export const surecartAdapter: SourceAdapter = {
  type: "surecart",
  label: "SureCart customers",
  icon: "CreditCard",
  listResources(ctx) {
    return sitesWithPlugin(ctx, "SureCart", "surecart");
  },
  async fetch(ctx, resourceId) {
    const rows = await callMethod<SureCartCustomer[]>(
      ctx,
      "@rightplace/wp-surecart.listCustomers",
      { resourceId, page: 1 },
    );
    return (rows || []).map((c) => ({
      externalId: String(c.id),
      email: c.email ?? null,
      name: c.name ?? undefined,
      raw: c as unknown as Record<string, unknown>,
    }));
  },
};

// ── Newsletter subscribers (@rightplace/bulk-email) ───────────────────────────
// One selectable row per list ("All subscribers") plus one per category (list).
// The category is encoded into the resourceId as `<bulkResourceId>|cat:<catId>`.
interface Subscriber {
  id: string;
  email?: string | null;
  first_name?: string | null;
  last_name?: string | null;
}
interface Category {
  id: string;
  name: string;
  member_count?: number;
}

const CAT_SEP = "|cat:";

export const bulkEmailAdapter: SourceAdapter = {
  type: "bulk-email",
  label: "Bulk Email Subscribers",
  icon: "Send",
  async listResources(ctx) {
    const lists = await listResourcesOfType(ctx, "bulk_email", "Bulk Email");
    const out: SourceResource[] = [];
    for (const l of lists) {
      const listName = l.label.replace(/^Bulk Email · /, "");
      // "All subscribers" node (tree root for this list; categories nest under it).
      out.push({
        resourceId: l.resourceId,
        label: `${listName} · All subscribers`,
      });
      // Category children.
      try {
        const res = await callMethod<{ items?: Category[] }>(
          ctx,
          "@rightplace/bulk-email.listCategories",
          { resourceId: l.resourceId },
        );
        for (const c of res?.items ?? []) {
          out.push({
            resourceId: `${l.resourceId}${CAT_SEP}${c.id}`,
            label: c.name,
            parentId: l.resourceId,
          });
        }
      } catch {
        // No categories / method unavailable — the "All subscribers" node stands.
      }
    }
    return out;
  },
  async fetch(ctx, resourceId) {
    const sep = resourceId.indexOf(CAT_SEP);
    const bulkId = sep >= 0 ? resourceId.slice(0, sep) : resourceId;
    const categoryId = sep >= 0 ? resourceId.slice(sep + CAT_SEP.length) : undefined;
    const res = await callMethod<{ items?: Subscriber[] }>(
      ctx,
      "@rightplace/bulk-email.listSubscribers",
      { resourceId: bulkId, limit: 1000, ...(categoryId ? { categoryId } : {}) },
    );
    const items = res?.items ?? [];
    return items.map((s) => ({
      externalId: String(s.id),
      email: s.email ?? null,
      name: joinName(s.first_name, s.last_name),
      raw: s as unknown as Record<string, unknown>,
      // Same subscriber via "All" or any category → one link per list.
      linkResourceId: bulkId,
    }));
  },
};

export const ADAPTERS: SourceAdapter[] = [
  emailAdapter,
  wpUsersAdapter,
  wooCustomersAdapter,
  shopifyCustomersAdapter,
  surecartAdapter,
  bulkEmailAdapter,
];

export function adapterByType(type: string): SourceAdapter | undefined {
  return ADAPTERS.find((a) => a.type === type);
}

export type { SourceAdapter, SourceResource, NormalizedRecord, AppletCtx };
