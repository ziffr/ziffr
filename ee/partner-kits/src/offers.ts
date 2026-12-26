// Kit Offers (GLOSSARY: Kit Offer, Kit Connection, Partner Kit): a partner offers a Starter Kit file to a connected client,
// whose Owner or Admin previews it and accepts or declines. Nothing applies itself: accepting runs the ordinary install or
// update of a Starter Kit, with its checks and confirmations. Visibility: the partner sees the client's name and what became
// of its own offers, never anything the client holds. An offer may also come from an Access Key of the Workspace itself
// (key-offers.ts); it is previewed and accepted here the same way.
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { audit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { assertFeature, assertPartnerFeatures } from "@ziffr/core/feature-access";
import { checkPack } from "@ziffr/core/pack";
import { assertManages, installPackReport, previewPack, readPackFile, storedItems, type PackPreview } from "@ziffr/core/packs";
import { readPackUpdate, updatePack, type UpdatePlan } from "@ziffr/core/pack-updates";
import { assertStillPartner, uuid } from "./connections";
import { checkedFlows } from "./flow-files";
import { tellManagersOfKitOffer } from "./offer-notice";

/** The most offers one connection may have waiting. */
export const MAX_OPEN = 20;
/** Pack ids only Ziffr publishes under; a partner offers none of them. */
export const RESERVED = "ziffr/";
const UPLOAD = { source: "upload", signed: false } as const;

/** What has become of an offer. */
export type KitOfferState = "open" | "accepted" | "declined" | "withdrawn";
/** One offer as either side lists it: the kit's name and version, never its contents. */
export type KitOfferFacts = { id: string; packId: string; name: string; version: string; state: KitOfferState; offeredAt: string; decidedAt: string | null };
/** A client of a partner, with what was offered to it. */
export type KitClient = { connectionId: string; client: string; addedAt: string; offers: KitOfferFacts[] };

export const COLUMNS = "id, pack_id, name, version, state, offered_at, decided_at";
export const facts = (r: Record<string, unknown>): KitOfferFacts => ({ id: r.id as string, packId: r.pack_id as string, name: r.name as string, version: r.version as string, state: r.state as KitOfferState, offeredAt: r.offered_at as string, decidedAt: r.decided_at as string | null });

/** A partner offers a Starter Kit file to one of its clients. The file is checked here; an offer of the same kit still waiting is replaced. */
export async function offerKit(actor: Actor, connectionId: unknown, text: unknown, flowsInput?: unknown): Promise<KitOfferFacts> {
  assertManages(actor);
  await assertPartnerFeatures(actor);
  const conn = await db().from("kit_connections").select("id, workspace_id, partner:workspaces!kit_connections_partner_workspace_id_fkey(name)").eq("id", uuid(connectionId)).eq("partner_workspace_id", actor.workspaceId).maybeSingle();
  if (conn.error) throw new Error("The connection could not be read.");
  if (!conn.data) throw new Forbidden();
  const file = typeof text === "string" ? text : "";
  const read = await readPackFile(actor, file);
  if (!read.ok) throw new Error(`The Starter Kit cannot be offered: ${read.problems[0].path ? `${read.problems[0].path} ` : ""}${read.problems[0].message}`);
  const { id: packId, name, version } = read.preview.manifest;
  if (packId.startsWith(RESERVED)) throw new Forbidden("A Starter Kit whose id starts with ziffr/ cannot be offered.");
  const flows = await checkedFlows(file, flowsInput);
  const replaced = await db().from("kit_offers").update({ state: "withdrawn", file: null, decided_at: new Date().toISOString() }).eq("connection_id", conn.data.id).eq("pack_id", packId).eq("state", "open").select("id");
  const open = await db().from("kit_offers").select("id", { count: "exact", head: true }).eq("connection_id", conn.data.id).eq("state", "open");
  if (replaced.error || open.error) throw new Error("The Starter Kit could not be offered.");
  if ((open.count ?? 0) >= MAX_OPEN) throw new Forbidden(`At most ${MAX_OPEN} offers may wait for one client.`);
  const made = await db().from("kit_offers").insert({ connection_id: conn.data.id, workspace_id: conn.data.workspace_id, pack_id: packId, name, version, file, flows, item_names: itemNames(file) }).select(COLUMNS).single();
  if (made.error) throw new Error("The Starter Kit could not be offered.");
  await audit(actor, { kind: "kit_offer.sent", object: { type: "pack", id: made.data.id as string, name }, details: { pack: packId, version } });
  // Told once while a kit waits: a newer version replacing it is no new notice.
  if (!replaced.data?.length) await tellManagersOfKitOffer({ workspaceId: conn.data.workspace_id as string, connectionId: conn.data.id as string, name, version, from: (conn.data.partner as unknown as { name: string }).name, except: actor.personId });
  return facts(made.data);
}

/** What each item of a checked kit file is and is called there, by its key (the partner's words). */
function itemNames(file: string): Record<string, { kind: string; name: string }> {
  const read = checkPack(file);
  if (!read.ok) return {};
  const s = storedItems(read.pack);
  const of = (kind: string, rows: { key: string; name: string; kind?: unknown }[]) => rows.map((r) => [r.key, { kind: typeof r.kind === "string" ? r.kind : kind, name: r.name }] as const);
  return Object.fromEntries([...of("metric", s.catalog), ...of("template", s.templates), ...of("view", s.views), ...of("theme", s.themes), ...of("look", s.looks)]);
}

/** A partner takes back an offer that is still waiting; needs no partner features, as ending does not. */
export async function withdrawKitOffer(actor: Actor, offerId: unknown): Promise<void> {
  assertManages(actor);
  const found = await db().from("kit_offers").select("id, name, pack_id, version, kit_connections!inner(partner_workspace_id)").eq("id", uuid(offerId)).eq("kit_connections.partner_workspace_id", actor.workspaceId).maybeSingle();
  if (found.error) throw new Error("The offer could not be read.");
  if (!found.data) throw new Forbidden();
  await decide(found.data.id as string, "withdrawn");
  await audit(actor, { kind: "kit_offer.withdrawn", object: { type: "pack", id: found.data.id as string, name: found.data.name as string }, details: { pack: found.data.pack_id as string, version: found.data.version as string } });
}

/** A partner's clients and what each was offered. `kept` skips the partner features check, so offers can still be withdrawn and connections ended. */
export async function listKitClients(actor: Actor, { kept = false }: { kept?: boolean } = {}): Promise<KitClient[]> {
  assertManages(actor);
  if (!kept) await assertPartnerFeatures(actor);
  const { data, error } = await db().from("kit_connections").select(`id, added_at, client:workspaces!kit_connections_workspace_id_fkey(name), kit_offers(${COLUMNS})`).eq("partner_workspace_id", actor.workspaceId).order("added_at");
  if (error) throw new Error("The clients could not be read.");
  return (data ?? []).map((r) => ({
    connectionId: r.id as string,
    client: (r.client as unknown as { name: string }).name,
    addedAt: r.added_at as string,
    offers: (r.kit_offers as Record<string, unknown>[]).map(facts).sort((a, b) => b.offeredAt.localeCompare(a.offeredAt)),
  }));
}

/** Who sent an offer: a partner over its Kit Connection, or a program with an Access Key of this Workspace. */
type Sender = { connection_id: string | null; kit_connections: { partner_workspace_id: string; partner: { name: string } } | null; access_keys: { name: string; revoked_at: string | null } | null };
const SENDER = "connection_id, kit_connections(partner_workspace_id, partner:workspaces!kit_connections_partner_workspace_id_fkey(name)), access_keys(name, revoked_at)";
/** What a revoked key sent is no longer offered: revoking is what an Owner does about a key that got out. */
const withdrawnByRevoking = (s: Sender) => Boolean(s.access_keys?.revoked_at);
const senderName = (s: Sender) => (s.kit_connections ? s.kit_connections.partner.name : (s.access_keys?.name ?? ""));

/** The offers waiting in this Workspace, newest first, with who offers each: a partner's name, or the name of the Access Key. */
export async function listKitOffers(actor: Actor): Promise<(KitOfferFacts & { partner: string; viaKey: boolean })[]> {
  assertManages(actor);
  const { data, error } = await db().from("kit_offers").select(`${COLUMNS}, ${SENDER}`).eq("workspace_id", actor.workspaceId).eq("state", "open").order("offered_at", { ascending: false });
  if (error) throw new Error("The offers could not be read.");
  return ((data ?? []) as unknown as (Record<string, unknown> & Sender)[]).filter((r) => !withdrawnByRevoking(r)).map((r) => ({ ...facts(r), partner: senderName(r), viaKey: r.connection_id === null }));
}

/** What accepting would do: an install's Preview, or for a kit installed already the plan of its update. Nothing is written. */
export type KitOfferPreview = { kind: "install"; preview: PackPreview } | { kind: "update"; installId: number; plan: UpdatePlan };

/** The waiting offer of this Workspace with its file, or Forbidden; the install of the same kit, if there is one, and whether this offer may update it. */
async function waiting(actor: Actor, offerId: unknown) {
  assertManages(actor);
  const found = await db().from("kit_offers").select(`id, pack_id, name, version, file, flows, ${SENDER}`).eq("id", uuid(offerId)).eq("workspace_id", actor.workspaceId).eq("state", "open").maybeSingle();
  if (found.error) throw new Error("The offer could not be read.");
  const offer = found.data as unknown as (Sender & { id: string; pack_id: string; name: string; version: string; file: string; flows: unknown }) | null;
  if (!offer || withdrawnByRevoking(offer)) throw new Forbidden("That offer is not waiting.");
  const had = await db().from("pack_installs").select("id, kit_connection_id, source, from_partner").eq("workspace_id", actor.workspaceId).eq("pack_id", offer.pack_id).maybeSingle();
  if (had.error) throw new Error("The offer could not be read.");
  // A partner updates only what came over its connection. The Workspace's own repository updates only what was brought in as
  // a file by its own people or by such a key: never a Marketplace's or a partner's Starter Kit.
  const elsewhere = had.data !== null && (offer.connection_id === null ? had.data.from_partner || had.data.kit_connection_id !== null || had.data.source !== "upload" : had.data.kit_connection_id !== offer.connection_id);
  return { offer, installId: had.data ? Number(had.data.id) : null, elsewhere };
}

/** Refuses to update a Starter Kit that did not come from this offer's sender. Told to the client only. */
function assertSameOrigin(elsewhere: boolean, offer: Sender) {
  if (elsewhere) throw new Forbidden(`This Starter Kit is installed here already, and not from ${offer.connection_id ? "this partner" : "an uploaded file"}. Uninstall it first to accept the offer.`);
}

/** A partner that lost its partner features, or a Workspace that lost Kit Tools for its own key's offer, is shown and accepted
 * nothing; declining still works. */
const assertOffering = (actor: Actor, offer: Sender) => (offer.kit_connections ? assertStillPartner(actor, offer.kit_connections.partner_workspace_id, new Forbidden("That offer is not waiting.")) : assertFeature(actor, "kit_tools"));

/** The Preview of a waiting offer, for the client's Owner or Admin. */
export async function previewKitOffer(actor: Actor, offerId: unknown): Promise<KitOfferPreview> {
  const { offer, installId, elsewhere } = await waiting(actor, offerId);
  await assertOffering(actor, offer);
  assertSameOrigin(elsewhere, offer);
  const cannot = (p: { path: string; message: string }) => new Error(`The Starter Kit cannot be read: ${p.path ? `${p.path} ` : ""}${p.message}`);
  if (installId === null) {
    const read = await previewPack(actor, offer.file, UPLOAD);
    if (!read.ok) throw cannot(read.problems[0]);
    return { kind: "install", preview: read.preview };
  }
  const read = await readPackUpdate(actor, installId, offer.file);
  if (!read.ok) throw cannot(read.problems[0]);
  return { kind: "update", installId, plan: read.plan };
}

/** The client accepts: the kit is installed, or the installed one updated, keeping what the client changed. Confirmations as for any uploaded file. */
export async function acceptKitOffer(actor: Actor, offerId: unknown, confirmed: { unsigned: boolean; assistantTexts: boolean; flows?: boolean }): Promise<{ installId: number }> {
  const { offer, installId, elsewhere } = await waiting(actor, offerId);
  await assertOffering(actor, offer);
  assertSameOrigin(elsewhere, offer);
  // Flows are accepted with the kit, so whoever accepts says they saw them (waitingOfferFlows).
  if (offer.flows && confirmed.flows !== true) throw new Forbidden("This offer brings flows. Look at them and confirm them to accept it.");
  // Claimed first, so that a withdrawal or a second press meanwhile cannot run beside this; given back if the install fails.
  await decide(offer.id, "accepted", { keepFile: true });
  let id = installId;
  try {
    if (id === null) id = (await installPackReport(actor, offer.file, UPLOAD, confirmed, offer.connection_id ?? undefined)).id;
    else await updatePack(actor, id, offer.file, UPLOAD, confirmed, offer.connection_id ?? { ownRepository: true });
  } catch (e) {
    // Fails only where a newer offer of this kit waits by now; then this one stays taken back.
    const back = await db().from("kit_offers").update({ state: "open", decided_at: null }).eq("id", offer.id);
    if (back.error) await db().from("kit_offers").update({ state: "withdrawn", file: null }).eq("id", offer.id);
    throw e;
  }
  await db().from("kit_offers").update({ file: null }).eq("id", offer.id);
  await audit(actor, { kind: "kit_offer.accepted", object: { type: "pack", id: offer.id, name: offer.name }, details: { pack: offer.pack_id, version: offer.version, ...(offer.connection_id ? { partner: senderName(offer) } : { key: senderName(offer) }) } });
  return { installId: id };
}

/** The client says no; nothing is installed. */
export async function declineKitOffer(actor: Actor, offerId: unknown): Promise<void> {
  const { offer } = await waiting(actor, offerId);
  await decide(offer.id, "declined");
  await audit(actor, { kind: "kit_offer.declined", object: { type: "pack", id: offer.id, name: offer.name }, details: { pack: offer.pack_id, version: offer.version, ...(offer.connection_id ? { partner: senderName(offer) } : { key: senderName(offer) }) } });
}

/** Moves an offer out of `open`, once; refused when it is no longer waiting. The caller has checked whose it is. */
async function decide(id: string, state: KitOfferState, options: { keepFile?: boolean } = {}) {
  const { data, error } = await db().from("kit_offers").update({ state, decided_at: new Date().toISOString(), ...(options.keepFile ? {} : { file: null }) }).eq("id", id).eq("state", "open").select("id");
  if (error) throw new Error("The offer could not be changed.");
  if (!data?.length) throw new Forbidden("That offer is not waiting.");
}
