// Import Links (spec 0081, ticket #1713; GLOSSARY: Import Link, Release List, Recipient, Release): a secret address a Recipient
// puts into a spreadsheet to read one list's numbers as plain CSV. It is a read-only data door, so: only the SHA-256 of the
// secret is kept; the link holds no access of its own, what it shows is worked out from its Recipient's rows at every read
// (a revoked Recipient's link shows what was released up to the cutoff and nothing newer, an erased one's nothing, an unknown,
// revoked or ended link all answer alike); it shows only what the Owner published (name, unit, period, value, version, status,
// date), never a Metric id, a draft, a reason, another Recipient or the Owner; every read is counted towards an hourly limit.
// A "fixed" link shows each number as it was released up to the moment the link was made; a "latest" link shows the newest, and
// says "unmaintained" when the Owner's Feature Access lapsed. Made and stopped only by the Recipient it belongs to
// (RecipientActor); the Owner's Audit Log gets a line for each, without the secret.
import { randomUUID } from "node:crypto";
import type { Actor, RecipientActor } from "@ziffr/core/actor";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { recordAudit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { featureAccess } from "@ziffr/core/feature-access";
import { openRows } from "@ziffr/core/sealed-columns";
import { accessByList, rowsOf } from "./recipient-reader";
import { importCsv, IMPORT_LINKS_PER_LIST, IMPORT_READS_PER_HOUR, readerOf, type ImportRow, type ImportStatus } from "./import-link-rules";
import { isSecret, mayRead, newSecret, secretHash, type ListAccess } from "./recipient-rules";

const UUID = /^[0-9a-f-]{36}$/;

/** What a Recipient is told of its own link. Never the secret: it is shown once, when the link is made, and kept only as a hash. */
export type ImportLinkView = { id: string; listId: string; mode: "fixed" | "latest"; createdAt: string; pinnedAt: string; lastReadAt: string | null; lastReader: "sheets" | "excel" | "other" | null };

/** The live row of this address for a list it may still read in full, or null. */
async function liveRow(actor: RecipientActor, listId: string): Promise<{ id: string; workspace_id: string } | null> {
  const rows = (await rowsOf(actor.addressHash)).filter((r) => r.list_id === listId);
  const access = accessByList(rows).get(listId);
  if (access?.kind !== "all") return null;
  const live = rows.filter((r) => r.status === "pending" || r.status === "active").sort((a, b) => a.id.localeCompare(b.id))[0];
  return live ? { id: live.id, workspace_id: live.workspace_id } : null;
}

/** Makes an Import Link for a list the Recipient may read in full now (one whose access ended makes none). Answers the secret once;
 * only its hash is kept. At most IMPORT_LINKS_PER_LIST live links per list. The Owner's Audit Log gets a line without it. */
export async function makeImportLink(actor: RecipientActor, listId: unknown, mode: unknown): Promise<{ id: string; secret: string }> {
  if (actor?.recipient !== true || typeof actor.addressHash !== "string" || typeof listId !== "string" || !UUID.test(listId)) throw new Forbidden();
  if (mode !== "fixed" && mode !== "latest") throw new Refused("Choose whether the link keeps these numbers or follows the latest.");
  const row = await liveRow(actor, listId);
  if (!row) throw new Forbidden();
  const secret = newSecret();
  const id = randomUUID();
  // Counted and written in one locked step in the database, so two requests at once cannot both pass the limit.
  const made = await db().rpc("add_release_import_link", { p_id: id, p_workspace: row.workspace_id, p_list: listId, p_recipient: row.id, p_exact: actor.addressHash, p_token: secretHash(secret), p_mode: mode, p_cap: IMPORT_LINKS_PER_LIST });
  if (made.error) throw new Error("The link could not be made.");
  if (made.data !== true) throw new Refused(`You have ${IMPORT_LINKS_PER_LIST} links on this list already. Stop one first.`);
  // The Owner's log says that a Recipient made a link on the list and how, never who or the secret.
  await recordAudit(row.workspace_id, null, { kind: "release_import_link.made", object: { type: "workspace", id: row.workspace_id }, details: { list: listId, mode } }, "Recipient");
  return { id, secret };
}

/** The Recipient's own live links on the lists it may still read, newest first. */
export async function listImportLinks(actor: RecipientActor): Promise<ImportLinkView[]> {
  if (actor?.recipient !== true || typeof actor.addressHash !== "string") throw new Forbidden();
  const { data, error } = await db().from("release_import_links").select("id, list_id, mode, created_at, pinned_at, last_read_at, last_reader").eq("exact_hash", actor.addressHash).is("revoked_at", null).order("created_at", { ascending: false });
  if (error) throw new Error("The links could not be read.");
  return (data ?? []).map((r) => ({ id: r.id as string, listId: r.list_id as string, mode: r.mode as "fixed" | "latest", createdAt: r.created_at as string, pinnedAt: r.pinned_at as string, lastReadAt: (r.last_read_at as string | null) ?? null, lastReader: (r.last_reader as ImportLinkView["lastReader"]) ?? null }));
}

/** Stops one of the Recipient's own links; it answers "not found" from then on. Another address's link is the same as none. */
export async function revokeImportLink(actor: RecipientActor, linkId: unknown): Promise<void> {
  if (actor?.recipient !== true || typeof actor.addressHash !== "string" || typeof linkId !== "string" || !UUID.test(linkId)) throw new Forbidden();
  const { data, error } = await db().from("release_import_links").update({ revoked_at: new Date().toISOString() }).eq("id", linkId).eq("exact_hash", actor.addressHash).is("revoked_at", null).select("workspace_id, list_id");
  if (error) throw new Error("The link could not be stopped.");
  if (!data?.length) throw new Forbidden();
  await recordAudit(data[0]!.workspace_id as string, null, { kind: "release_import_link.revoked", object: { type: "workspace", id: data[0]!.workspace_id as string }, details: { list: data[0]!.list_id as string } }, "Recipient");
}

/** What a read of an Import Link's address answers. Unknown, stopped, erased and ended-access links are all "not_found", alike. */
export type ImportRead = { status: "ok"; csv: string } | { status: "not_found" } | { status: "rate_limited" };

type ReleaseRow = Record<string, unknown>;

/** A read of `/api/release-import/<secret>.csv`: the CSV of the list the link belongs to, as its Recipient may see it now. */
export async function readImportLink(secret: unknown, userAgent: string | null = null, now = new Date()): Promise<ImportRead> {
  if (!isSecret(secret)) return { status: "not_found" };
  const { data, error } = await db().rpc("read_release_import_link", { p_hash: secretHash(secret), p_limit: IMPORT_READS_PER_HOUR, p_reader: readerOf(userAgent) });
  if (error) throw new Error("The link could not be read.");
  const link = (data as { workspace_id: string; list_id: string; exact_hash: string; mode: "fixed" | "latest"; pinned_at: string; allowed: boolean }[] | null)?.[0];
  if (!link) return { status: "not_found" };
  // What the address may see of this list is worked out now, from its rows: a revoked or erased Recipient is not served beyond the cutoff.
  const access = accessByList((await rowsOf(link.exact_hash)).filter((r) => r.list_id === link.list_id)).get(link.list_id);
  if (!access || access.kind === "none") return { status: "not_found" };
  if (!link.allowed) return { status: "rate_limited" };
  return { status: "ok", csv: importCsv(await rowsFor(link, access, now)) };
}

/** Which releases one read shows: one row per number, chosen from the columns that need no key, so only the chosen ones are opened. */
async function rowsFor(link: { workspace_id: string; list_id: string; mode: "fixed" | "latest"; pinned_at: string }, access: ListAccess, now: Date): Promise<ImportRow[]> {
  const [list, items, versions] = await Promise.all([
    db().from("release_lists").select("owner_id").eq("id", link.list_id).maybeSingle(),
    db().from("release_list_items").select("metric_id, position").eq("list_id", link.list_id),
    versionsOf(link.list_id),
  ]);
  if (list.error || items.error) throw new Error("The numbers could not be read.");
  // SECURITY (AGENTS.md rule 3): the cutoff of a revoked Recipient applies here, and a fixed link adds its own moment.
  const pinned = new Date(link.pinned_at).getTime();
  const seen = versions.filter((r) => mayRead(access, r.published_at as string));
  // A number whose Metric was deleted is told apart by the name it was published under, which is sealed.
  const gone = new Map((await openRows("releases", link.workspace_id, await releaseColumns(link.list_id, "id, metric_name", seen.filter((r) => r.metric_id === null).map((r) => r.id as string)))).map((r) => [r.id as string, String(r.metric_name)]));
  // A latest link of a list that nobody keeps up (no Owner left, or the Owner lapsed) says so; a fixed one never does (it is frozen by its own choice).
  const lapsed = link.mode === "latest" && (!list.data?.owner_id || (await lapsedFor(list.data.owner_id as string, link.workspace_id, now)));
  const groups = new Map<string, ReleaseRow[]>();
  for (const r of seen) {
    const key = r.metric_id === null || r.metric_id === undefined ? `gone:${gone.get(r.id as string)}` : `m:${r.metric_id}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const chosen: { key: string; id: string; newerThan: boolean }[] = [];
  for (const [key, group] of groups) {
    const byNewest = [...group].sort((x, y) => (y.version as number) - (x.version as number));
    const newestLive = byNewest.find((r) => !r.withdrawn_at);
    // Fixed: the newest release up to the moment of making; a number first released later is not in this link.
    const picked = link.mode === "fixed" ? byNewest.find((r) => new Date(r.published_at as string).getTime() <= pinned) : byNewest[0];
    if (picked) chosen.push({ key, id: picked.id as string, newerThan: Boolean(newestLive && (newestLive.version as number) > (picked.version as number)) });
  }
  const full = await openRows("releases", link.workspace_id, await releaseColumns(link.list_id, "id, version, metric_name, unit, decimals, period_start, value, value_sealed, published_at, withdrawn_at", chosen.map((c) => c.id)));
  const byId = new Map(full.map((r) => [r.id as string, r]));
  const position = new Map((items.data ?? []).map((i) => [i.metric_id as number, i.position as number]));
  const out: { order: number; row: ImportRow }[] = [];
  for (const { key, id, newerThan } of chosen) {
    const picked = byId.get(id);
    if (!picked) continue;
    const withdrawn = Boolean(picked.withdrawn_at);
    let status: ImportStatus = "current";
    if (withdrawn) status = "withdrawn";
    else if (link.mode === "fixed" && newerThan) status = "newer available";
    else if (lapsed) status = "unmaintained";
    else if (access.kind === "until") status = "frozen";
    const metricId = key.startsWith("m:") ? Number(key.slice(2)) : null;
    out.push({
      order: metricId === null ? Number.MAX_SAFE_INTEGER : position.get(metricId) ?? Number.MAX_SAFE_INTEGER,
      row: { name: typeof picked.metric_name === "string" ? picked.metric_name : "", unit: typeof picked.unit === "string" ? picked.unit : "", periodStart: String(picked.period_start).slice(0, 10), value: withdrawn ? null : Number(picked.value), decimals: Number(picked.decimals), version: picked.version as number, status, releasedOn: new Date(picked.published_at as string).toISOString().slice(0, 10) },
    });
  }
  return out.sort((a, b) => a.order - b.order).map((o) => o.row);
}

/** How many rows one request of the database asks for. */
const PAGE = 1000;

/** Every version of a list's releases, without names or values: enough to choose the newest of each number. */
async function versionsOf(listId: string): Promise<ReleaseRow[]> {
  const out: ReleaseRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db().from("releases").select("id, metric_id, version, published_at, withdrawn_at").eq("list_id", listId).order("id").range(from, from + PAGE - 1);
    if (error) throw new Error("The numbers could not be read.");
    out.push(...((data ?? []) as ReleaseRow[]));
    if ((data?.length ?? 0) < PAGE) return out;
  }
}

/** The named columns of these releases of one list, in pieces small enough for a request address. */
async function releaseColumns(listId: string, columns: string, ids: string[]): Promise<ReleaseRow[]> {
  const out: ReleaseRow[] = [];
  for (let from = 0; from < ids.length; from += 100) {
    const { data, error } = await db().from("releases").select(columns).eq("list_id", listId).in("id", ids.slice(from, from + 100));
    if (error) throw new Error("The numbers could not be read.");
    out.push(...((data ?? []) as unknown as ReleaseRow[]));
  }
  return out;
}

/** Whether the list's Owner no longer keeps the numbers up to date: they left the Workspace or are no longer an Owner of it
 * (only an Owner publishes), or the Feature Access for Release Lists lapsed. */
async function lapsedFor(ownerId: string, workspaceId: string, now: Date): Promise<boolean> {
  const { data, error } = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", ownerId).maybeSingle();
  if (error) throw new Error("The numbers could not be read.");
  if (data?.role !== "owner") return true;
  const actor: Actor = { personId: ownerId, workspaceId, role: data.role };
  const access = await featureAccess(actor, "release_lists", now);
  return access.value === false || access.value === 0;
}
