// The flows beside a Starter Kit once offered (spec 0005; GLOSSARY: Starter Kit, Kit Offer, Access Key): what a person sees
// before accepting, what an Owner or Admin downloads afterwards, and what a repository's release job asks and reports.
// Security: every read is held to the acting Workspace. A flow is downloaded or installed only from an accepted offer.
// Ziffr never holds the n8n key; of an installed workflow it keeps the id and a hash.
import { creatorOf, Forbidden, type Actor, type KeyActor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { assertFeature } from "./feature-access";
import { uuid } from "./kit-offers";
import { assertManages } from "./packs";
import { shownFlows, type ShownFlow, type StoredFlow } from "./kit-flow-files";
import { assertOfferKey } from "./kit-offers-by-key";

/** What the release job says it did with one flow. */
const RESULTS = ["installed", "updated", "unchanged", "changed", "switched_on"] as const;
/** One of those results. */
export type FlowResult = (typeof RESULTS)[number];
/** One accepted flow of a kit, with what the release job last reported of it. */
export type AcceptedFlow = ShownFlow & { offerId: string; installed: { result: FlowResult; version: string; reportedAt: string } | null };
/** A kit whose accepted offer brought flows. */
export type AcceptedKitFlows = { offerId: string; packId: string; name: string; version: string; flows: AcceptedFlow[] };

/** The flows of each offer waiting here, by offer id: what an Owner or Admin sees before accepting. */
export async function waitingOfferFlows(actor: Actor): Promise<Record<string, ShownFlow[]>> {
  assertManages(actor);
  const { data, error } = await db().from("kit_offers").select("id, flows").eq("workspace_id", actor.workspaceId).eq("state", "open").not("flows", "is", null);
  if (error) throw new Error("The flows could not be read.");
  return Object.fromEntries((data ?? []).map((r) => [r.id as string, shownFlows(r.flows as StoredFlow[])]));
}

type Accepted = { id: string; pack_id: string; name: string; version: string; flows: StoredFlow[] | null };

/** The newest accepted offer of each kit here. One whose install is still running (its file not yet dropped) is not counted. */
async function newestAccepted(workspaceId: string, packId?: string): Promise<Accepted[]> {
  let query = db().from("kit_offers").select("id, pack_id, name, version, flows").eq("workspace_id", workspaceId).eq("state", "accepted").is("file", null);
  if (packId) query = query.eq("pack_id", packId);
  const { data, error } = await query.order("decided_at", { ascending: false });
  if (error) throw new Error("The flows could not be read.");
  const newest = new Map<string, Accepted>();
  for (const r of (data ?? []) as Accepted[]) if (!newest.has(r.pack_id)) newest.set(r.pack_id, r);
  return [...newest.values()];
}

type Install = { pack_id: string; file: string; version: string; workflow_id: string | null; hash: string | null; result: FlowResult; reported_at: string };

async function installsOf(workspaceId: string, packId?: string): Promise<Install[]> {
  let query = db().from("kit_flow_installs").select("pack_id, file, version, workflow_id, hash, result, reported_at").eq("workspace_id", workspaceId);
  if (packId) query = query.eq("pack_id", packId);
  const { data, error } = await query;
  if (error) throw new Error("The flows could not be read.");
  return (data ?? []) as Install[];
}

/** The flows of the Starter Kits added from the Marketplace, in the same shape; `id` is the row's own. */
async function fromMarketplace(workspaceId: string): Promise<Accepted[]> {
  const { data, error } = await db().from("pack_flows").select("id, pack_id, name, version, flows").eq("workspace_id", workspaceId);
  if (error) throw new Error("The flows could not be read.");
  return (data ?? []) as Accepted[];
}

/** The accepted flows of this Workspace's kits, by kit name, for its Owner or Admin. */
export async function listAcceptedFlows(actor: Actor): Promise<AcceptedKitFlows[]> {
  assertManages(actor);
  const [offered, added, installs] = await Promise.all([newestAccepted(actor.workspaceId), fromMarketplace(actor.workspaceId), installsOf(actor.workspaceId)]);
  // One list per kit: what was added from the Marketplace is what is installed.
  const offers = [...added, ...offered.filter((o) => !added.some((a) => a.pack_id === o.pack_id))];
  return offers.filter((o) => o.flows?.length).map((o) => ({
    offerId: o.id,
    packId: o.pack_id,
    name: o.name,
    version: o.version,
    flows: shownFlows(o.flows).map((f) => {
      const had = installs.find((i) => i.pack_id === o.pack_id && i.file === f.file);
      return { ...f, offerId: o.id, installed: had ? { result: had.result, version: had.version, reportedAt: had.reported_at } : null };
    }),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

/** One accepted flow's file, to import into n8n by hand. */
export async function downloadFlow(actor: Actor, offerId: unknown, file: unknown): Promise<{ file: string; text: string }> {
  assertManages(actor);
  const { data, error } = await db().from("kit_offers").select("flows").eq("id", uuid(offerId)).eq("workspace_id", actor.workspaceId).eq("state", "accepted").is("file", null).maybeSingle();
  if (error) throw new Error("The flow could not be read.");
  let kept = data?.flows as StoredFlow[] | null | undefined;
  if (!kept) {
    const added = await db().from("pack_flows").select("flows").eq("id", uuid(offerId)).eq("workspace_id", actor.workspaceId).maybeSingle();
    if (added.error) throw new Error("The flow could not be read.");
    kept = added.data?.flows as StoredFlow[] | undefined;
  }
  const flow = kept?.find((f) => f.file === file);
  if (!flow) throw new Forbidden("That flow cannot be downloaded.");
  // Kept compact; written out for a person to read.
  return { file: flow.file, text: JSON.stringify(JSON.parse(flow.text), null, 2) };
}

const PACK_ID = /^[a-z0-9][a-z0-9._/-]{2,99}$/;
const VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
function kitName(pack: unknown, version: unknown) {
  if (typeof pack !== "string" || !PACK_ID.test(pack) || typeof version !== "string" || !VERSION.test(version) || version.length > 20) throw new Error("Name the kit's id (pack) and version.");
  return { pack, version };
}

/** What became of this key's offer of one kit version: the accepted flows' hashes once accepted, and what was installed. */
async function keyState(actor: KeyActor, pack: string, version: string) {
  const sent = await db().from("kit_offers").select("id, state, file, flows, offered_at").eq("workspace_id", actor.workspaceId).eq("access_key_id", actor.key.id).eq("pack_id", pack).eq("version", version).order("offered_at", { ascending: false }).limit(1);
  if (sent.error) throw new Error("The offer could not be read.");
  const offer = sent.data?.[0] as { id: string; state: string; file: string | null; flows: StoredFlow[] | null; offered_at: string } | undefined;
  const none = { flows: [] as StoredFlow[], installs: [] as Install[] };
  if (!offer) return { ...none, state: "none" as const, offerId: null };
  if (offer.state === "open" || (offer.state === "accepted" && offer.file !== null)) return { ...none, state: "waiting" as const, offerId: offer.id };
  if (offer.state !== "accepted") {
    const newer = await db().from("kit_offers").select("id").eq("workspace_id", actor.workspaceId).eq("pack_id", pack).gt("offered_at", offer.offered_at).limit(1);
    if (newer.error) throw new Error("The offer could not be read.");
    const state = newer.data?.length ? "replaced" : (offer.state as "declined" | "withdrawn");
    return { ...none, state: offer.state === "declined" ? ("declined" as const) : state, offerId: offer.id };
  }
  const [current] = await newestAccepted(actor.workspaceId, pack);
  if (current?.id !== offer.id) return { ...none, state: "replaced" as const, offerId: offer.id };
  return { state: "accepted" as const, offerId: offer.id, flows: offer.flows ?? [], installs: await installsOf(actor.workspaceId, pack) };
}

/** The release job installs flows into n8n, which needs Kit Tools on top of a key that may offer. */
async function assertFlowKey(actor: KeyActor) {
  await assertOfferKey(actor);
  await assertFeature(creatorOf(actor), "kit_tools");
}

/** For a repository's release job: the state of its offer, and per accepted flow the hash and what was installed before. */
export async function keyKitFlows(actor: KeyActor, kit: { pack: unknown; version: unknown }) {
  await assertFlowKey(actor);
  const { pack, version } = kitName(kit.pack, kit.version);
  const found = await keyState(actor, pack, version);
  return {
    state: found.state,
    flows: found.flows.map((f) => ({ file: f.file, hash: f.hash })),
    installed: found.installs.map((i) => ({ file: i.file, workflowId: i.workflow_id, hash: i.hash })),
  };
}

/** The release job reports what it did with accepted flows. A skipped flow keeps the workflow and hash recorded before. */
export async function reportKitFlows(actor: KeyActor, input: unknown): Promise<void> {
  await assertFlowKey(actor);
  const body = (input && typeof input === "object" ? input : {}) as { pack?: unknown; version?: unknown; installed?: unknown };
  const { pack, version } = kitName(body.pack, body.version);
  const found = await keyState(actor, pack, version);
  if (found.state !== "accepted") throw new Forbidden("That offer is not accepted, so nothing is installed from it.");
  if (!Array.isArray(body.installed) || !body.installed.length || body.installed.length > found.flows.length) throw new Error('"installed" lists what was done with accepted flows.');
  const rows = body.installed.map((entry) => {
    const { file, result, workflowId, hash } = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    if (!found.flows.some((f) => f.file === file) || !RESULTS.includes(result as FlowResult)) throw new Error("Each entry names an accepted flow and a known result.");
    const had = found.installs.find((i) => i.file === file);
    const skipped = result === "changed" || result === "switched_on";
    if (!skipped && (typeof workflowId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(workflowId) || typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash))) throw new Error("An installed flow needs its workflowId and hash.");
    return {
      workspace_id: actor.workspaceId, pack_id: pack, file: file as string, result: result as string, reported_at: new Date().toISOString(),
      version: skipped && had ? had.version : version,
      workflow_id: skipped ? (had?.workflow_id ?? null) : (workflowId as string),
      hash: skipped ? (had?.hash ?? null) : (hash as string),
    };
  });
  if (new Set(rows.map((r) => r.file)).size !== rows.length) throw new Error("Each flow is named once.");
  const saved = await db().from("kit_flow_installs").upsert(rows, { onConflict: "workspace_id,pack_id,file" });
  if (saved.error) throw new Error("The report could not be kept.");
  const changed = rows.filter((r) => r.result === "installed" || r.result === "updated").length;
  if (changed) await audit(creatorOf(actor), { kind: "kit_offer.flows_reported", object: { type: "pack", id: found.offerId!, name: pack }, details: { pack, version, flows: changed }, accessKeyId: Number(actor.key.id) });
}
