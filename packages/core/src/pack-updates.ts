// Updating and uninstalling Packs (spec 0030, #276; GLOSSARY: Pack). Every function takes the Actor first; Owners and
// Admins only (Owners when Themes are involved), never in the demo.
// An item nobody changed is replaced by the new version; one the Workspace changed is kept as it is, with the new
// version waiting beside it until someone takes it. Uninstalling removes what nobody changed and nothing uses, and
// keeps the rest without its mark. What was made from a Pack (Metrics, dashboards, decks, Workflows) is never touched.
// Security: a new version is checked in full like any Pack file, and each step is one database step.
import { MAX_APP_LOOKS } from "./app-look-choice";
import { db } from "./db";
import { Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { assertNotMadeUp } from "./made-up-person";
import { assertPartnerFeatures } from "./feature-access";
import { checkPack, versionBelow, type Pack } from "./pack";
import { cleanLogo, PACK_LOGO_MAX_BYTES } from "@ziffr/pack/logo";
import { withoutRecipesWhereNotIncluded } from "./pack-recipes-left-out";
import { assertManages, itemHash, packLogoOf, safeLogo, themeHashInput, itemKeys, keptManifest, PACK_CAPS, storedItems, type PackOrigin, noRoomForLook } from "./packs";
import { packLogoAddress } from "./brand-logo";
import { packLooks } from "./pack-stored-looks";
import { ensureBaseline, recordVersion } from "./versions";
import type { ThemeSlides } from "./types";

/** Where an installed item lives. */
type Table = "catalog" | "templates" | "designs" | "themes" | "looks";
const TABLE: Record<Table, string> = { catalog: "catalog_metrics", templates: "team_templates", designs: "view_designs", themes: "themes", looks: "app_looks" };
const CATALOG_FIELDS = ["category", "name", "description", "unit", "unit_position", "format", "decimals", "period", "submission_rule", "polarity", "target_min", "target_max", "sources", "aggregation", "industries", "segments", "formula"] as const;

/** What a Pack item is, in the words the pages use. */
export type ItemKind = "metric" | "dashboard" | "widget" | "deck" | "workflow" | "view" | "theme" | "look";

/** An item's id: a number, but a saved App Look's is a UUID. */
type Id = number | string;

/** One copy of an installed item in the Workspace: where it is, the hash it was installed with, and its hash now. */
type Copy = { table: Table; id: Id; key: string; kind: ItemKind; name: string; installedHash: string; currentHash: string; offer: unknown; updatedAt: string | null; /** A Theme whose logo is exactly the Pack's. */ holdsPackLogo: boolean; /** A look that is applied now. */ applied?: boolean; look?: unknown };

/** What is hashed of a stored row: exactly what installing hashed (packs.ts storedItems), read back from the database. */
function stored(table: Table, r: Record<string, unknown>, ownThemes: ReadonlySet<number>, packLogo: string | null): unknown {
  if (table === "catalog") {
    const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    const row = Object.fromEntries(CATALOG_FIELDS.map((f) => [f, f === "target_min" || f === "target_max" ? n(r[f]) : f === "decimals" ? Number(r[f]) : r[f] ?? null]));
    // As installing hashed it: these fields are there only for an entry that brings Tags or a Calculation Note, or is
    // a Total (packs.ts storedItems).
    const range = r.allowed_min != null || r.allowed_max != null ? { allowed_min: n(r.allowed_min), allowed_max: n(r.allowed_max) } : {};
    return { ...row, ...range, ...(Array.isArray(r.tags) && r.tags.length ? { tags: r.tags } : {}), ...(r.total ? { total: r.total } : {}), ...(r.calculation_note ? { calculation_note: r.calculation_note } : {}), ...(Array.isArray(r.other_names) && r.other_names.length ? { other_names: r.other_names } : {}) };
  }
  if (table === "templates") {
    // A Deck Template's Theme is the installed Theme's id, which the hash leaves out: it was not known when hashed. Any
    // other Theme is a change the Workspace made.
    const theme = (r.body as { themeId?: unknown } | null)?.themeId;
    const body = r.kind === "deck" && (theme === null || theme === undefined || ownThemes.has(Number(theme))) ? { ...(r.body as object), themeId: null } : r.body;
    // A Widget Template's view and size are hashed too; the other kinds leave those columns empty.
    return { kind: r.kind, name: r.name, description: r.description, slots: r.slots, body, ...(r.kind === "widget" ? { view: r.view, w: Number(r.w), h: Number(r.h) } : {}) };
  }
  if (table === "designs") return { name: r.name, body: r.body };
  // A look that was renamed here no longer matches: its own name is compared apart from the Pack's (the column pack_as).
  if (table === "looks") return r.name === r.pack_as ? { name: r.pack_from, look: r.look } : { renamed: r.name, look: r.look };
  return themeHashInput(r.name, r.tokens, r.slides as Record<string, unknown> | null, packLogo);
}

const kindOf = (table: Table, r: Record<string, unknown>): ItemKind => (table === "catalog" ? "metric" : table === "designs" ? "view" : table === "themes" ? "theme" : table === "looks" ? "look" : (r.kind as ItemKind));

/** The install of this Workspace by id, or Forbidden. */
async function installOf(actor: Actor, installId: number) {
  if (!Number.isInteger(installId)) throw new Forbidden();
  const { data } = await db().from("pack_installs").select("id, pack_id, version, item_keys, manifest").eq("id", installId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!data) throw new Forbidden();
  return data as { id: number; pack_id: string; version: string; item_keys: string[]; manifest: Omit<Pack, "contents"> & { logo?: unknown } };
}

/** Every copy still marked as from this install, with its hash as installed and now. */
async function copiesOf(actor: Actor, installId: number): Promise<Copy[]> {
  const cols: Record<Table, string> = {
    catalog: `id, pack_key, pack_hash, pack_offer, tags, total, calculation_note, other_names, allowed_min, allowed_max, ${CATALOG_FIELDS.join(", ")}`,
    templates: "id, pack_key, pack_hash, pack_offer, updated_at, kind, name, description, view, slots, body, w, h",
    designs: "id, pack_key, pack_hash, pack_offer, name, body",
    themes: "id, pack_key, pack_hash, pack_offer, updated_at, name, tokens, slides",
    looks: "id, pack_key, pack_hash, name, look, applied, pack_from, pack_as",
  };
  const out: Copy[] = [];
  const ownThemes = new Set<number>();
  // The Pack's logo as installed, from the install's own record, checked again as it is read.
  const { data: inst } = await db().from("pack_installs").select("manifest").eq("id", installId).eq("workspace_id", actor.workspaceId).maybeSingle();
  const kept = (inst?.manifest as { logo?: unknown } | null)?.logo;
  const packLogo = kept === undefined ? null : cleanLogo(kept, PACK_LOGO_MAX_BYTES);
  // Themes first: whether a Deck Template still uses the Theme installed with it depends on them.
  for (const table of ["themes", "catalog", "templates", "designs", "looks"] as Table[]) {
    const { data, error } = await db().from(TABLE[table]).select(cols[table]).eq("workspace_id", actor.workspaceId).eq("pack_install_id", installId);
    if (error) throw new Error("The Starter Kit's items could not be read.");
    for (const r of (data ?? []) as unknown as Record<string, unknown>[]) {
      if (table === "themes") ownThemes.add(Number(r.id));
      out.push({ table, id: table === "looks" ? String(r.id) : Number(r.id), ...(table === "looks" ? { applied: r.applied === true, look: r.look } : {}), key: String(r.pack_key), kind: kindOf(table, r), name: String(r.name), installedHash: String(r.pack_hash), currentHash: itemHash(stored(table, r, ownThemes, packLogo)), offer: r.pack_offer ?? null, updatedAt: (r.updated_at as string | null) ?? null, holdsPackLogo: table === "themes" && packLogo !== null && (r.slides as { logo?: unknown } | null)?.logo === packLogo });
    }
  }
  return out;
}

/** For a partner's overview (spec 0005): which items of one install in a client's Workspace differ from what was installed.
 * Only for the partner's Owners and Admins with the partner features, and only for an install that came over a live Kit
 * Connection with the acting Workspace. Visibility: it returns the kit's item keys and whether each is gone, never a name,
 * a content or anything else the client holds. */
export async function changedKitItems(partner: Actor, installId: number): Promise<{ key: string; removed: boolean }[]> {
  assertManages(partner);
  await assertPartnerFeatures(partner);
  if (!Number.isInteger(installId)) throw new Forbidden();
  const { data, error } = await db().from("pack_installs").select("workspace_id, item_keys, kit_connections!inner(partner_workspace_id)")
    .eq("id", installId).eq("kit_connections.partner_workspace_id", partner.workspaceId).maybeSingle();
  if (error) throw new Error("The Starter Kit could not be read.");
  if (!data) throw new Forbidden();
  const client = { ...partner, workspaceId: data.workspace_id as string };
  const copies = await copiesOf(client, installId);
  const here = new Set(copies.map((c) => c.key));
  return [
    ...copies.filter((c) => c.currentHash !== c.installedHash).map((c) => ({ key: c.key, removed: false })),
    ...((data.item_keys as string[] | null) ?? []).filter((k) => !here.has(k)).map((key) => ({ key, removed: true })),
  ];
}

/** The Themes of the Workspace something uses: a dashboard's, a deck's, or the default. */
async function themesInUse(actor: Actor, ids: number[]): Promise<Set<number>> {
  if (!ids.length) return new Set();
  const ws = actor.workspaceId;
  const [d, k, t] = await Promise.all([
    db().from("dashboards").select("theme_id").eq("workspace_id", ws).in("theme_id", ids),
    db().from("decks").select("theme_id").eq("workspace_id", ws).in("theme_id", ids),
    db().from("themes").select("id").eq("workspace_id", ws).eq("is_default", true).in("id", ids),
  ]);
  return new Set([...(d.data ?? []).map((r) => Number(r.theme_id)), ...(k.data ?? []).map((r) => Number(r.theme_id)), ...(t.data ?? []).map((r) => Number(r.id))]);
}

/** One item of an update as the update page lists it: what the new version does to it, and what happens to the copy. */
export type UpdateItem = {
  key: string; kind: ItemKind; name: string;
  change: "added" | "changed" | "removed" | "same";
  /** The Workspace changed its copy since it was installed. */
  changedHere: boolean;
  /** add: added; replace: the copy becomes the new version; offer: the copy stays, the new version waits beside it;
   * delete: removed with the Pack; unmark: kept, no longer from the Pack; skip: removed here, not added again; none. */
  outcome: "add" | "replace" | "offer" | "delete" | "unmark" | "skip" | "none";
  /** An Analysis Recipe (or a template holding one) the plan does not include: an installed copy stays untouched, a new one is not added. */
  leftOut?: true;
  /** Why a copy stays as it is although the new version differs: the applied App Look (spec 0121). */
  note?: string;
  /** A Metric entry whose new version suggests an Allowed range (spec 0107): the lowest and highest, either may be null.
   * Only a suggestion kept on the Metric Catalog entry: no Metric is given a range by an update, and nothing applies one
   * while the range is off for people. This plan is for Owners and Admins only (planUpdate). */
  suggestedRange?: { min: number | null; max: number | null };
};

/** What updating to a file would do, before anything is written. */
export type UpdatePlan = {
  from: string; to: string; name: string;
  /** A new major version "may change how things look or work". */
  major: boolean;
  items: UpdateItem[];
  /** Names of the Recipes (and templates holding one) this plan leaves out, installed or new. */
  leftOut?: string[];
  /** App Looks of the new version that will not be saved, with why. */ looksLeftOut?: { name: string; reason: string }[]; assistantTexts: { path: string; text: string }[];
  /** The logo before (its address on this site, null when none) and after (the new file's, a data address checked again),
   * and whether they differ, for the update page to show side by side (spec 0039). */
  logo: { before: string | null; after: string | null; changed: boolean };
  /** The new version's author, whose logo it is. */
  author: string;
  blocked: string | null;
};

type Ops = Record<Table, { insert: unknown[]; replace: unknown[]; offer: unknown[]; delete: Id[]; unmark: Id[] }> & { guard: Guard[] };
/** A template or Theme the step replaces or deletes, as it was read: changed since, the whole step stops, so an edit
 * made meanwhile is never overwritten or deleted. Catalog entries and View Designs cannot be changed in a Workspace. */
type Guard = { table: "templates" | "themes"; id: Id; updated_at: string | null } | { table: "looks"; id: Id; name: string; look: unknown; applied: boolean };
const guardOf = (c: Copy): Guard[] => {
  if (c.table === "looks") return [{ table: c.table, id: c.id, name: c.name, look: c.look, applied: c.applied === true }];
  return c.table === "templates" || c.table === "themes" ? [{ table: c.table, id: c.id, updated_at: c.updatedAt }] : [];
};
const themeIds = (copies: Copy[]) => copies.filter((c) => c.table === "themes").map((c) => Number(c.id));
/** Something uses it: a Theme a dashboard, deck or the default wears, or the look that is applied. */
const inUseBy = (c: Copy, themes: Set<number>) => (c.table === "themes" && themes.has(Number(c.id))) || c.applied === true;

/** Why an update would push the Workspace past a Pack cap, or null. Friendly message only: update_pack counts again in the
 * database under the Workspace's lock, and that is what holds when two steps run at once. */
async function overCaps(actor: Actor, ops: Ops): Promise<string | null> {
  const [entries, templates] = await Promise.all([
    db().from("catalog_metrics").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId),
    db().from("team_templates").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId),
  ]);
  const grow = (t: Table) => ops[t].insert.length - ops[t].delete.length;
  const e = entries.count ?? 0, t = templates.count ?? 0;
  if (grow("catalog") > 0 && e + grow("catalog") > PACK_CAPS.entries) return `A Workspace keeps at most ${PACK_CAPS.entries} Metric Catalog entries from Starter Kits; this update would pass that.`;
  if (grow("templates") > 0 && t + grow("templates") > PACK_CAPS.templates) return `A Workspace keeps at most ${PACK_CAPS.templates} templates; this update would pass that. Delete some first.`;
  return null;
}

/** The looks of the new version that are not saved: refused by the checks, or past the cap (those are dropped from
 * `items`). The database holds the cap itself; this is what the person is told. */
async function looksNotTaken(actor: Actor, pack: Parameters<typeof packLooks>[0], ops: Ops, items: UpdateItem[]): Promise<{ name: string; reason: string }[]> {
  const out = packLooks(pack).refused.map((l) => ({ name: l.name, reason: l.reason }));
  if (!ops.looks.insert.length) return out;
  const { count } = await db().from("app_looks").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId);
  const room = Math.max(0, MAX_APP_LOOKS - (count ?? 0) + ops.looks.delete.length);
  for (const row of ops.looks.insert.slice(room) as { key: string; name: string }[]) {
    out.push({ name: row.name, reason: noRoomForLook });
    const at = items.findIndex((i) => i.kind === "look" && i.key === row.key);
    if (at >= 0) items.splice(at, 1);
  }
  return out;
}

/** Works out an update: the plan for the page and the operations for the database. */
async function planUpdate(actor: Actor, installId: number, text: string) {
  assertManages(actor);
  const install = await installOf(actor, installId);
  const res = checkPack(typeof text === "string" ? text : "");
  if (!res.ok) return { ok: false as const, problems: res.problems };
  const pack = res.pack;
  const copies = await copiesOf(actor, installId);
  // The same rule as installing: nothing that draws an Analysis Recipe is added where the plan has no Recipes (spec 0116).
  const { stored: next, leftOut, leftOutKeys } = await withoutRecipesWhereNotIncluded(actor, storedItems(pack));
  const nextItems: { table: Table; key: string; kind: ItemKind; name: string; hash: string; row: Record<string, unknown> }[] = [
    ...next.catalog.map((r) => ({ table: "catalog" as const, key: r.key, kind: "metric" as const, name: r.name, hash: r.hash, row: r as Record<string, unknown> })),
    ...next.templates.map((r) => ({ table: "templates" as const, key: r.key, kind: r.kind as ItemKind, name: r.name, hash: r.hash, row: r as Record<string, unknown> })),
    ...next.views.map((r) => ({ table: "designs" as const, key: r.key, kind: "view" as const, name: r.name, hash: r.hash, row: r as Record<string, unknown> })),
    ...next.themes.map((r) => ({ table: "themes" as const, key: r.key, kind: "theme" as const, name: r.name, hash: r.hash, row: r as Record<string, unknown> })),
    ...next.looks.map((r) => ({ table: "looks" as const, key: r.key, kind: "look" as const, name: r.name, hash: r.hash, row: r as Record<string, unknown> })),
  ];
  // By key, through Maps: a key is only ever a key.
  const byKey = new Map(copies.map((c) => [c.key, c]));
  const nextKeys = new Set(nextItems.map((i) => i.key));
  const wasInstalled = new Set(install.item_keys ?? []);
  const inUse = await themesInUse(actor, themeIds(copies));
  // A look the new version brings that fails the checks: a saved copy stays as it is.
  const failing = new Set(packLooks(pack).refused.map((l) => l.key));
  const ops: Ops = { ...Object.fromEntries((Object.keys(TABLE) as Table[]).map((t) => [t, { insert: [], replace: [], offer: [], delete: [], unmark: [] }])), guard: [] } as unknown as Ops;
  const items: UpdateItem[] = [];
  // The logo the Pack had until now, noted with a Theme's offer so that taking it later still knows what was the Pack's.
  const oldLogo = install.manifest.logo === undefined ? null : cleanLogo(install.manifest.logo, PACK_LOGO_MAX_BYTES);
  const leave = (c: Copy, change: UpdateItem["change"]) => {
    const changedHere = c.currentHash !== c.installedHash;
    const keep = changedHere || inUseBy(c, inUse);
    ops[c.table][keep ? "unmark" : "delete"].push(c.id);
    if (!keep) ops.guard.push(...guardOf(c));
    items.push({ key: c.key, kind: c.kind, name: c.name, change, changedHere, outcome: keep ? "unmark" : "delete" });
  };
  for (const n of nextItems) {
    const c = byKey.get(n.key);
    if (c && (c.table !== n.table || c.kind !== n.kind)) leave(c, "removed");
    if (!c || c.table !== n.table || c.kind !== n.kind) {
      if (c || !wasInstalled.has(n.key)) {
        ops[n.table].insert.push(n.row);
        items.push({ key: n.key, kind: n.kind, name: n.name, change: "added", changedHere: false, outcome: "add" });
      } else items.push({ key: n.key, kind: n.kind, name: n.name, change: "same", changedHere: true, outcome: "skip" });
      continue;
    }
    const changedHere = c.currentHash !== c.installedHash;
    if (n.hash === c.installedHash) {
      items.push({ key: n.key, kind: n.kind, name: c.name, change: "same", changedHere, outcome: "none" });
    } else if (c.applied) {
      // The applied look dresses the whole Workspace's screens: it keeps its content and `pack_hash`, so a later update can replace it.
      items.push({ key: n.key, kind: n.kind, name: c.name, change: "changed", changedHere, outcome: "none", note: "Applied: kept as it is" });
    } else if (!changedHere) {
      ops[n.table].replace.push({ ...n.row, id: c.id });
      ops.guard.push(...guardOf(c));
      items.push({ key: n.key, kind: n.kind, name: n.name, change: "changed", changedHere, outcome: "replace" });
    } else {
      // A changed look is kept as it is: there is nowhere to hold a second version of it.
      if (n.table !== "looks") ops[n.table].offer.push({ id: c.id, offer: n.table === "themes" ? { ...n.row, pack_logo_before: oldLogo } : n.row });
      items.push({ key: n.key, kind: n.kind, name: c.name, change: "changed", changedHere, outcome: n.table === "looks" ? "none" : "offer" });
    }
  }
  // A Recipe the plan leaves out is not "removed from the Pack": an installed copy stays as it is (a lapse must not delete work), named as left out.
  for (const c of copies) {
    if (nextKeys.has(c.key)) continue;
    if (failing.has(c.key)) items.push({ key: c.key, kind: c.kind, name: c.name, change: "same", changedHere: c.currentHash !== c.installedHash, outcome: "none" });
    else if (leftOutKeys.has(c.key)) items.push({ key: c.key, kind: c.kind, name: c.name, change: "same", changedHere: c.currentHash !== c.installedHash, outcome: "none", leftOut: true });
    else leave(c, "removed");
  }
  // Say which entries suggest a range, so the update page can show it beside the item.
  for (const n of nextItems) {
    if (n.table !== "catalog" || (n.row.allowed_min == null && n.row.allowed_max == null)) continue;
    const item = items.find((i) => i.key === n.key && i.kind === "metric");
    if (item && item.change !== "same") item.suggestedRange = { min: (n.row.allowed_min as number | null) ?? null, max: (n.row.allowed_max as number | null) ?? null };
  }
  const blocked = pack.id !== install.pack_id ? `This file is the Starter Kit “${pack.id}”, not “${install.pack_id}”.`
    : (!versionBelow(install.version, pack.version) ? `This file is version ${pack.version}; ${install.version} is installed. An update needs a higher version.`
      : (copies.some((c) => c.table === "themes") || next.themes.length) && actor.role !== "owner" ? "This Starter Kit holds Themes, and only Owners change Themes: an Owner updates it."
        : await overCaps(actor, ops));
  const was = oldLogo;
  const now = safeLogo(pack);
  const logo = { before: packLogoAddress(actor.workspaceId, installId, install.manifest.logo), after: now, changed: was !== now };
  const looksLeftOut = await looksNotTaken(actor, pack, ops, items);
  const plan: UpdatePlan = { ...(looksLeftOut.length ? { looksLeftOut } : {}), from: install.version, to: pack.version, name: pack.name, author: pack.author.name, major: pack.version.split(".")[0] !== install.version.split(".")[0], items, ...(leftOut.length ? { leftOut } : {}), assistantTexts: res.assistantTexts.map(({ path, text: t }) => ({ path, text: t })), logo, blocked };
  const holdsLooks = Boolean(pack.contents.looks?.length) || copies.some((c) => c.table === "looks");
  return { ok: true as const, plan, ops, pack, holdsLooks, stored: next, // A held-back key stays in item_keys while it was installed, even when its copy was deleted on purpose: dropped, it would come back as "new" when Recipes are on again.
    keptKeys: [...leftOutKeys, ...failing].filter((k) => wasInstalled.has(k) && !nextKeys.has(k)) };
}

/** What updating an installed Pack from a newer file would do (Owners and Admins); nothing is written. */
export async function readPackUpdate(actor: Actor, installId: number, text: string): Promise<{ ok: true; plan: UpdatePlan } | { ok: false; problems: { path: string; line: number | null; message: string }[] }> {
  const res = await planUpdate(actor, Number(installId), text);
  return res.ok ? { ok: true, plan: res.plan } : res;
}

/** Updates an installed Pack from a newer file, after the person confirmed the file did not come from the Marketplace
 * and, when it has any, that they read its texts aimed at assistants. One database step; audited. */
export async function updatePackFile(actor: Actor, installId: number, text: string, confirmed: { unsigned: boolean; assistantTexts: boolean }): Promise<UpdatePlan> {
  return updatePack(actor, installId, text, { source: "upload", signed: false }, confirmed);
}

/** Updates an installed Pack from a newer file from `origin`: an unsigned one only after the person confirmed it. For a Kit
 * Offer, `kit` names the sender and only an install that sender may update is changed, checked in the same database step: a
 * Kit Connection's id, or the Workspace's own repository (never a partner's install). */
export async function updatePack(actor: Actor, installId: number, text: string, origin: PackOrigin, confirmed: { unsigned: boolean; assistantTexts: boolean }, kit?: string | { ownRepository: true }): Promise<UpdatePlan> {
  const res = await planUpdate(actor, Number(installId), text);
  if (!res.ok) throw new Error(`The Starter Kit cannot be updated: ${res.problems[0].path ? `${res.problems[0].path} ` : ""}${res.problems[0].message}`);
  if (res.plan.blocked) throw new Forbidden(res.plan.blocked);
  // A borrowed made-up Admin changes no saved look, by any way (app-look-choice.ts).
  if (res.holdsLooks) await assertNotMadeUp(actor, "change the Workspace's App Looks");
  if (!origin.signed && !confirmed?.unsigned) throw new Error("Confirm that you install a file the Marketplace did not check.");
  if (res.plan.assistantTexts.length && !confirmed.assistantTexts) throw new Error("Confirm that you read the texts aimed at assistants first.");
  // The Audit Log notes that the logo was added, changed or removed, never its bytes.
  const before = await db().from("pack_installs").select("manifest").eq("id", Number(installId)).eq("workspace_id", actor.workspaceId).maybeSingle();
  const was = cleanLogo((before.data?.manifest as { logo?: unknown } | null)?.logo, PACK_LOGO_MAX_BYTES);
  const now = packLogoOf(res.pack);
  const logoChange = was === now ? "same" : !was ? "added" : !now ? "removed" : "changed";
  const { error } = await db().rpc(typeof kit === "string" ? "update_pack_from_kit" : kit ? "update_pack_from_repository" : "update_pack_with_looks", {
    ...(typeof kit === "string" ? { p_connection: kit } : {}),
    p_workspace: actor.workspaceId, p_install: Number(installId), p_by: actor.personId,
    p_install_row: { version: res.pack.version, license: res.pack.license, manifest: keptManifest(res.pack, origin, res.stored), item_keys: [...itemKeys(res.stored), ...res.keptKeys], source: origin.source, signed: origin.signed },
    p_ops: res.ops,
  });
  if (error?.code === "ZF4K1") throw new Forbidden(typeof kit === "string" ? "This Starter Kit is no longer installed from this partner; nothing was changed." : "This Starter Kit did not come from a file; nothing was changed.");
  if (error?.code === "40001") throw new Error("Something of this Starter Kit changed meanwhile; choose the file again to see what an update does now.");
  // Only which constraint failed chooses the words; the database's own text never reaches a person.
  const sameName = error?.code === "23505" && /catalog_metrics_workspace_name_key/.test(error.message ?? "");
  if (sameName) throw new Error("This Workspace's Metric Catalog has an entry of the same name as one this version adds; nothing was changed.");
  if (error) throw new Error("The Starter Kit could not be updated; nothing was changed.");
  await audit(actor, { kind: "pack.updated", object: { type: "pack", id: Number(installId), name: res.pack.name }, details: { pack: res.pack.id, from: res.plan.from, version: res.plan.to, source: origin.source, ...(logoChange === "same" ? {} : { logo: logoChange }) } });
  return res.plan;
}

/** What uninstalling would remove and keep, and why each kept item stays. */
export type UninstallPlan = {
  name: string; version: string; remove: { kind: ItemKind; name: string }[]; keep: { kind: ItemKind; name: string; why: "changed" | "in use" }[];
  /** The Themes that are kept and still show the Pack's own logo, and whose logo it is (spec 0039): the page offers to take it out. */
  logo: { author: string; themes: string[] } | null;
  blocked: string | null;
};

async function planUninstall(actor: Actor, installId: number) {
  assertManages(actor);
  const install = await installOf(actor, installId);
  const copies = await copiesOf(actor, installId);
  const inUse = await themesInUse(actor, themeIds(copies));
  const plan: UninstallPlan = { name: install.manifest.name, version: install.version, remove: [], keep: [], logo: null, blocked: null };
  const logoThemes: { id: number; name: string }[] = [];
  const del: Record<Table, Id[]> & { guard: Guard[] } = { catalog: [], templates: [], designs: [], themes: [], looks: [], guard: [] };
  for (const c of copies) {
    if (c.currentHash !== c.installedHash) plan.keep.push({ kind: c.kind, name: c.name, why: "changed" });
    else if (inUseBy(c, inUse)) plan.keep.push({ kind: c.kind, name: c.name, why: "in use" });
    else { plan.remove.push({ kind: c.kind, name: c.name }); del[c.table].push(c.id); del.guard.push(...guardOf(c)); continue; }
    if (c.holdsPackLogo) logoThemes.push({ id: Number(c.id), name: c.name });
  }
  if (logoThemes.length) plan.logo = { author: install.manifest.author.name, themes: logoThemes.map((t) => t.name) };
  if (copies.some((c) => c.table === "themes") && actor.role !== "owner") plan.blocked = "This Starter Kit holds Themes, and only Owners change Themes: an Owner uninstalls it.";
  return { plan, del, install, logoThemes, holdsLooks: copies.some((c) => c.table === "looks") };
}

/** What uninstalling an installed Pack would do (Owners and Admins); nothing is written. */
export async function readUninstall(actor: Actor, installId: number): Promise<UninstallPlan> {
  return (await planUninstall(actor, Number(installId))).plan;
}

/** Uninstalls a Pack: removes what nobody changed and nothing uses, keeps the rest without its mark. One database step;
 * audited. Metrics and everything else made from the Pack stay as they are. With `removeLogo`, the kept Themes that still
 * show the Pack's logo, exactly, lose it afterwards; a logo the Workspace chose is never touched (spec 0039). */
export async function uninstallPack(actor: Actor, installId: number, opts: { removeLogo?: boolean } = {}): Promise<UninstallPlan> {
  const { plan, del, install, logoThemes, holdsLooks } = await planUninstall(actor, Number(installId));
  if (plan.blocked) throw new Forbidden(plan.blocked);
  if (holdsLooks) await assertNotMadeUp(actor, "change the Workspace's App Looks");
  const { error } = await db().rpc("uninstall_pack_with_looks", { p_workspace: actor.workspaceId, p_install: Number(installId), p_delete: del });
  if (error) throw new Error(error.code === "40001" ? "Something of this Starter Kit changed meanwhile; look at what uninstalling does again." : "The Starter Kit could not be uninstalled; nothing was changed.");
  let logoRemoved = 0;
  if (opts.removeLogo === true && logoThemes.length) {
    const packLogo = cleanLogo(install.manifest.logo, PACK_LOGO_MAX_BYTES);
    for (const t of logoThemes) {
      // Read again just before: only a logo that still equals the Pack's goes, whatever happened since the plan.
      const { data } = await db().from("themes").select("slides, updated_at").eq("id", t.id).eq("workspace_id", actor.workspaceId).maybeSingle();
      const slides = data?.slides as ThemeSlides | null;
      if (!data || !packLogo || !slides || slides.logo !== packLogo) continue;
      // Only if nobody saved the Theme since it was read: an edit made meanwhile is never overwritten.
      try {
        await ensureBaseline("theme", t.id, actor.personId);
        const { data: done } = await db().from("themes").update({ slides: { ...slides, logo: null, logo_ratio: 3 }, updated_at: new Date().toISOString() }).eq("id", t.id).eq("workspace_id", actor.workspaceId).eq("updated_at", data.updated_at as string).select("id");
        if (done?.length) { await recordVersion("theme", t.id, actor.personId, { message: "Removed the uninstalled Starter Kit's logo" }); logoRemoved++; }
      } catch { /* the Theme stays as it is */ }
    }
  }
  await audit(actor, { kind: "pack.uninstalled", object: { type: "pack", id: Number(installId), name: plan.name }, details: { pack: install.pack_id, version: install.version, removed: plan.remove.length, kept: plan.keep.length, ...(opts.removeLogo === true && logoThemes.length ? { logo_removed_from: logoRemoved } : {}) } });
  return plan;
}

/** An item the Workspace changed, with a newer version of its Pack waiting beside it. */
export type OfferedItem = { table: "templates" | "themes"; id: number; kind: ItemKind; name: string; packName: string };

/** The items with a newer version waiting, for Owners and Admins. Only templates and Themes can be changed in a
 * Workspace, so only they are ever offered. */
export async function offeredItems(actor: Actor): Promise<OfferedItem[]> {
  if ((actor as { key?: unknown }).key || (actor.role !== "owner" && actor.role !== "admin")) return [];
  const ws = actor.workspaceId;
  const [t, h, i] = await Promise.all([
    db().from("team_templates").select("id, owner_id, kind, name, pack_install_id").eq("workspace_id", ws).not("pack_offer", "is", null),
    db().from("themes").select("id, name, pack_install_id").eq("workspace_id", ws).not("pack_offer", "is", null),
    db().from("pack_installs").select("id, manifest").eq("workspace_id", ws),
  ]);
  const names = new Map((i.data ?? []).map((r) => [Number(r.id), String((r.manifest as { name?: string }).name ?? "")]));
  return [
    ...(t.data ?? []).filter((r) => r.owner_id === actor.personId || actor.role === "owner").map((r) => ({ table: "templates" as const, id: Number(r.id), kind: r.kind as ItemKind, name: String(r.name), packName: names.get(Number(r.pack_install_id)) ?? "" })),
    ...(actor.role === "owner" ? h.data ?? [] : []).map((r) => ({ table: "themes" as const, id: Number(r.id), kind: "theme" as const, name: String(r.name), packName: names.get(Number(r.pack_install_id)) ?? "" })),
  ];
}

/** Takes the newer version waiting beside a changed item (Owners and Admins; Owners for a Theme): the copy becomes it,
 * and the copy as it was stays in its Versions, so it can be restored. */
export async function takeNewVersion(actor: Actor, table: "templates" | "themes", id: number): Promise<void> {
  assertManages(actor);
  if (table === "themes" && actor.role !== "owner") throw new Forbidden("Only Owners change Themes.");
  if (table !== "templates" && table !== "themes") throw new Forbidden();
  const { data } = await db().from(TABLE[table]).select(table === "templates" ? "id, owner_id, pack_install_id, pack_offer" : "id, pack_install_id, pack_offer, slides, updated_at").eq("id", Number(id)).eq("workspace_id", actor.workspaceId).maybeSingle();
  const row = data as { owner_id?: string; pack_install_id: number | null; pack_offer: unknown; slides?: { logo?: unknown; logo_ratio?: unknown } | null; updated_at?: string | null } | null;
  if (!row?.pack_offer || !row.pack_install_id) throw new Forbidden();
  // Only a template's creator changes it (or an Owner): an Admin does not overwrite someone else's edit.
  if (table === "templates" && row.owner_id !== actor.personId && actor.role !== "owner") throw new Forbidden("Only whoever installed the Starter Kit, or an Owner, takes a new version of its templates.");
  const o = row.pack_offer as Record<string, unknown>;
  const type = table === "themes" ? "theme" : "template";
  await ensureBaseline(type, Number(id), actor.personId);
  let update: Record<string, unknown>;
  if (table === "themes") {
    // A logo the Workspace set, or removed from what the Pack had, stays: the new version never replaces it (spec 0039).
    // Only a Theme still showing the old Pack's logo, or one that never had a logo, takes the new version's.
    // The old Pack's logo is noted in the offer when it was made (the install's own record already holds the new one).
    const oldPack = typeof o.pack_logo_before === "string" ? cleanLogo(o.pack_logo_before, PACK_LOGO_MAX_BYTES) : null;
    const cur = typeof row.slides?.logo === "string" ? row.slides.logo : "";
    const keepLogo = cur ? cur !== oldPack : oldPack !== null;
    update = { name: o.name, tokens: o.tokens, slides: keepLogo ? { ...(o.slides as object), logo: cur || null, logo_ratio: typeof row.slides?.logo_ratio === "number" ? row.slides.logo_ratio : 3 } : o.slides };
  }
  else {
    let body = o.body as Record<string, unknown>;
    // A Deck Template's Theme, by its key in the Pack: the Theme installed with it, if the Workspace still has it.
    if (typeof o.theme_key === "string") {
      const { data: theme } = await db().from("themes").select("id").eq("workspace_id", actor.workspaceId).eq("pack_install_id", row.pack_install_id).eq("pack_key", o.theme_key).maybeSingle();
      body = { ...body, themeId: theme ? Number(theme.id) : null };
    }
    update = { name: o.name, description: o.description, slots: o.slots, body, ...(o.kind === "widget" ? { view: o.view, w: o.w, h: o.h } : {}) };
  }
  let q = db().from(TABLE[table]).update({ ...update, pack_hash: o.hash, pack_offer: null, updated_at: new Date().toISOString() }).eq("id", Number(id)).eq("workspace_id", actor.workspaceId).eq("pack_install_id", row.pack_install_id).not("pack_offer", "is", null);
  // A Theme saved since it was read (its logo included) is not overwritten.
  if (table === "themes" && row.updated_at) q = q.eq("updated_at", row.updated_at);
  const { error, data: done } = await q.select("id");
  if (error || (table === "themes" && !done?.length)) throw new Error("The new version could not be taken.");
  await recordVersion(type, Number(id), actor.personId, { message: "Took the Starter Kit's new version" });
}
