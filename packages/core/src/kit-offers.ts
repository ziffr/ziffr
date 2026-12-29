// Kit Offers (GLOSSARY: Kit Offer, Access Key, Starter Kit): a Workspace's own repository offers a Starter Kit file
// (kit-offers-by-key.ts), and its Owner or Admin previews it and accepts or declines. Nothing applies itself: accepting runs the
// ordinary install or update of a Starter Kit, with its checks and confirmations.
import { installSolution, isSolutionFile, previewSolution, type SolutionChoices, type SolutionPreview } from "./solutions";
import { Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { forgetPackFlows } from "./pack-flows";
import { assertManages, installPackReport, previewPack, type PackPreview } from "./packs";
import { readPackUpdate, updatePack, type UpdatePlan } from "./pack-updates";

/** The most offers from Access Keys that may wait in one Workspace. */
export const MAX_OPEN = 20;
/** Pack ids only Ziffr publishes under; no offer may use one. */
export const RESERVED = "ziffr/";
const UPLOAD = { source: "upload", signed: false } as const;

/** What has become of an offer. */
export type KitOfferState = "open" | "accepted" | "declined" | "withdrawn";
/** One offer as it is listed: the kit's name and version, never its contents. */
export type KitOfferFacts = { id: string; packId: string; name: string; version: string; state: KitOfferState; offeredAt: string; decidedAt: string | null };
/** The columns a listing reads: never the file. */
export const COLUMNS = "id, pack_id, name, version, state, offered_at, decided_at";
/** A row of those columns as it is listed. */
export const facts = (r: Record<string, unknown>): KitOfferFacts => ({ id: r.id as string, packId: r.pack_id as string, name: r.name as string, version: r.version as string, state: r.state as KitOfferState, offeredAt: r.offered_at as string, decidedAt: r.decided_at as string | null });

/** An id from a browser, or Forbidden. */
export function uuid(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Forbidden();
  return value;
}

/** The Access Key that sent an offer. */
type Sender = { access_keys: { name: string; revoked_at: string | null } | null };
const SENDER = "access_keys(name, revoked_at)";
/** What a revoked key sent is no longer offered: revoking is what an Owner does about a key that got out. */
const withdrawnByRevoking = (s: Sender) => Boolean(s.access_keys?.revoked_at);
const senderName = (s: Sender) => s.access_keys?.name ?? "";

/** The offers waiting in this Workspace, newest first, with the name of the Access Key that sent each. */
export async function listKitOffers(actor: Actor): Promise<(KitOfferFacts & { key: string })[]> {
  assertManages(actor);
  const { data, error } = await db().from("kit_offers").select(`${COLUMNS}, ${SENDER}`).eq("workspace_id", actor.workspaceId).eq("state", "open").order("offered_at", { ascending: false });
  if (error) throw new Error("The offers could not be read.");
  return ((data ?? []) as unknown as (Record<string, unknown> & Sender)[]).filter((r) => !withdrawnByRevoking(r)).map((r) => ({ ...facts(r), key: senderName(r) }));
}

/** What accepting would do: an install's Preview, or for a kit installed already the plan of its update. Nothing is written. */
export type KitOfferPreview = { kind: "solution"; preview: SolutionPreview } | { kind: "install"; preview: PackPreview } | { kind: "update"; installId: number; plan: UpdatePlan };

/** The waiting offer of this Workspace with its file, or Forbidden; the install of the same kit, if there is one, and whether an offer may update it. */
async function waiting(actor: Actor, offerId: unknown) {
  assertManages(actor);
  const found = await db().from("kit_offers").select(`id, pack_id, name, version, file, flows, ${SENDER}`).eq("id", uuid(offerId)).eq("workspace_id", actor.workspaceId).eq("state", "open").maybeSingle();
  if (found.error) throw new Error("The offer could not be read.");
  const offer = found.data as unknown as (Sender & { id: string; pack_id: string; name: string; version: string; file: string; flows: unknown }) | null;
  if (!offer || withdrawnByRevoking(offer)) throw new Forbidden("That offer is not waiting.");
  const had = await db().from("pack_installs").select("id, source, from_partner").eq("workspace_id", actor.workspaceId).eq("pack_id", offer.pack_id).maybeSingle();
  if (had.error) throw new Error("The offer could not be read.");
  // The Workspace's own repository updates only what was brought in as a file: never a Marketplace's Starter Kit, nor one
  // that was ever installed from a partner (from_partner).
  const elsewhere = had.data !== null && (had.data.source !== "upload" || had.data.from_partner);
  return { offer, installId: had.data ? Number(had.data.id) : null, elsewhere };
}

/** Refuses to update a Starter Kit that did not come from a file. */
function assertSameOrigin(elsewhere: boolean) {
  if (elsewhere) throw new Forbidden("This Starter Kit is installed here already, and not from an uploaded file. Uninstall it first to accept the offer.");
}

/** The Preview of a waiting offer, for the Workspace's Owner or Admin. */
export async function previewKitOffer(actor: Actor, offerId: unknown): Promise<KitOfferPreview> {
  const { offer, installId, elsewhere } = await waiting(actor, offerId);
  assertSameOrigin(elsewhere);
  const cannot = (p: { path: string; message: string }) => new Error(`The Starter Kit cannot be read: ${p.path ? `${p.path} ` : ""}${p.message}`);
  if (installId === null && isSolutionFile(offer.file)) return { kind: "solution", preview: await previewSolution(actor, offer.file) };
  if (installId === null) {
    const read = await previewPack(actor, offer.file, UPLOAD);
    if (!read.ok) throw cannot(read.problems[0]);
    return { kind: "install", preview: read.preview };
  }
  const read = await readPackUpdate(actor, installId, offer.file);
  if (!read.ok) throw cannot(read.problems[0]);
  return { kind: "update", installId, plan: read.plan };
}

/** The Workspace accepts: the kit is installed, or the installed one updated, keeping what was changed here. Confirmations as for any uploaded file. */
export async function acceptKitOffer(actor: Actor, offerId: unknown, confirmed: { unsigned: boolean; assistantTexts: boolean; terms?: string; flows?: boolean } & Pick<SolutionChoices, "people" | "lines" | "shares" | "templates">): Promise<{ installId: number | null }> {
  const { offer, installId, elsewhere } = await waiting(actor, offerId);
  assertSameOrigin(elsewhere);
  // Flows are accepted with the kit, so whoever accepts says they saw them (waitingOfferFlows).
  if (offer.flows && confirmed.flows !== true) throw new Forbidden("This offer brings flows. Look at them and confirm them to accept it.");
  // Claimed first, so that a withdrawal or a second press meanwhile cannot run beside this; given back if the install fails.
  await decide(offer.id, "accepted", { keepFile: true });
  let id = installId;
  try {
    // A Kit Solution is installed as Workspaces of its own, with no install in this one.
    if (id === null && isSolutionFile(offer.file)) await installSolution(actor, offer.file, confirmed);
    else if (id === null) id = (await installPackReport(actor, offer.file, UPLOAD, confirmed)).id;
    else await updatePack(actor, id, offer.file, UPLOAD, confirmed, { ownRepository: true });
  } catch (e) {
    // Fails only where a newer offer of this kit waits by now; then this one stays taken back.
    const back = await db().from("kit_offers").update({ state: "open", decided_at: null }).eq("id", offer.id);
    if (back.error) await db().from("kit_offers").update({ state: "withdrawn", file: null }).eq("id", offer.id);
    throw e;
  }
  await db().from("kit_offers").update({ file: null }).eq("id", offer.id);
  await audit(actor, { kind: "kit_offer.accepted", object: { type: "pack", id: offer.id, name: offer.name }, details: { pack: offer.pack_id, version: offer.version, key: senderName(offer) } });
  // The offer's flows now count, not those an earlier install from the Marketplace kept.
  await forgetPackFlows(actor, offer.pack_id);
  return { installId: id };
}

/** The Workspace says no; nothing is installed. */
export async function declineKitOffer(actor: Actor, offerId: unknown): Promise<void> {
  const { offer } = await waiting(actor, offerId);
  await decide(offer.id, "declined");
  await audit(actor, { kind: "kit_offer.declined", object: { type: "pack", id: offer.id, name: offer.name }, details: { pack: offer.pack_id, version: offer.version, key: senderName(offer) } });
}

/** Moves an offer out of `open`, once; refused when it is no longer waiting. The caller has checked whose it is. */
async function decide(id: string, state: KitOfferState, options: { keepFile?: boolean } = {}) {
  const { data, error } = await db().from("kit_offers").update({ state, decided_at: new Date().toISOString(), ...(options.keepFile ? {} : { file: null }) }).eq("id", id).eq("state", "open").select("id");
  if (error) throw new Error("The offer could not be changed.");
  if (!data?.length) throw new Forbidden("That offer is not waiting.");
}
