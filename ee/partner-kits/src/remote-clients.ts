// Remote Clients (GLOSSARY: Remote Client, Kit Offer, Access Key; spec 0005, ticket T18): a partner's clients whose Workspace
// is on another Installation. The partner keeps that Installation's address and a kits:offer Access Key the client gave it,
// offers kits through GET and POST /api/v1/kit-offers, and links to the client's Server Section. The client ends it by
// revoking the key.
// Visibility: the key shows only what became of the offers it sent, so that is all the partner ever learns. The key is sealed
// at rest and never leaves the server again: no function here returns it. What the other Installation answers is untrusted.
// Outbound calls go through outboundRequest (https, public addresses only, no redirect, bounded), count against a daily
// limit and are written to the Audit Log. Every operation is the partner's Owners' and Admins' with the partner features,
// except removing, which needs no plan.
import { randomUUID } from "node:crypto";
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { audit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { assertPartnerFeatures } from "@ziffr/core/feature-access";
import { assertNotMadeUp } from "@ziffr/core/made-up-person";
import { outboundRequest, outboundUrlProblem } from "@ziffr/core/outbound-request";
import { assertManages } from "@ziffr/core/packs";
import { openSecretRotating, sealSecret, secretsKey } from "@ziffr/core/secrets";
import { uuid } from "./connections";
import { flowTexts, type StoredFlow } from "./flow-files";
import type { KitOfferFacts, KitOfferState } from "./offers";

/** The most Remote Clients one partner Workspace keeps. */
export const MAX_REMOTE_CLIENTS = 100;
/** The most calls one partner Workspace sends to other Installations in a day (UTC). */
export const MAX_REMOTE_CALLS_PER_DAY = 500;
/** The most bytes of an answer that are read. */
const MAX_ANSWER = 256 * 1024;
const MAX_LISTED = 100;

/** How requests leave; a test puts its own here. */
export const remoteTransport = { send: outboundRequest };

/** Why the last call did not go through. */
export type RemoteProblem = "key_refused" | "unreachable" | "refused";
/** What a person is told about each. */
export const REMOTE_PROBLEM_WORDS: Record<RemoteProblem, string> = {
  key_refused: "The key no longer works there. Ask the client for a new one.",
  unreachable: "That Ziffr could not be reached.",
  refused: "That Ziffr did not take the call.",
};

/** A Remote Client as listed: never its key. */
export type RemoteClient = { id: string; name: string; address: string; addedAt: string; checkedAt: string | null; problem: RemoteProblem | null; offers: KitOfferFacts[] };

const STATES: KitOfferState[] = ["open", "accepted", "declined", "withdrawn"];
const text = (v: unknown, max: number): string | null => (typeof v === "string" && v.length > 0 && v.length <= max ? v.replace(/[\p{Cc}\p{Cf}]/gu, "") : null);
const time = (v: unknown): string | null => (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

/** One offer of the other Installation's answer, or null where it is not one. Only these fields are kept. */
function remoteOffer(value: unknown): KitOfferFacts | null {
  const o = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const id = text(o.id, 40), packId = text(o.packId, 100), name = text(o.name, 200), version = text(o.version, 20), offeredAt = time(o.offeredAt);
  const state = STATES.find((s) => s === o.state);
  if (!id || !packId || !name || !version || !offeredAt || !state) return null;
  return { id, packId, name, version, state, offeredAt, decidedAt: time(o.decidedAt) };
}

type Answer = { ok: true; value: unknown } | { ok: false; problem: RemoteProblem };

/** One call to a client's Installation: counted first, then sent. Nothing of the answer's error text is passed on. */
async function call(actor: Actor, to: { address: string; key: string }, method: "GET" | "POST", expected: number, body?: string): Promise<Answer> {
  const slot = await db().rpc("partner_remote_call_take", { p_workspace: actor.workspaceId, p_cap: MAX_REMOTE_CALLS_PER_DAY });
  if (slot.error?.code === "ZF4P2") throw new Forbidden("A Practice or Showcase Workspace has no clients.");
  if (slot.error) throw new Error("The call could not be made.");
  if (!slot.data) throw new Forbidden(`At most ${MAX_REMOTE_CALLS_PER_DAY} calls to other Installations a day. Try again tomorrow.`);
  let answer;
  try {
    answer = await remoteTransport.send(new URL("/api/v1/kit-offers", to.address), {
      method, body, maxBytes: MAX_ANSWER,
      headers: { authorization: `Bearer ${to.key}`, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
    });
  } catch {
    return { ok: false, problem: "unreachable" };
  }
  if (answer.status === 401 || answer.status === 403) return { ok: false, problem: "key_refused" };
  if (answer.status !== expected || answer.tooBig) return { ok: false, problem: "refused" };
  try {
    return { ok: true, value: JSON.parse(answer.body) };
  } catch {
    return { ok: false, problem: "refused" };
  }
}

/** The offers the key sent, as the other Installation lists them. */
async function readOffers(actor: Actor, to: { address: string; key: string }): Promise<{ ok: true; offers: KitOfferFacts[] } | { ok: false; problem: RemoteProblem }> {
  const answer = await call(actor, to, "GET", 200);
  if (!answer.ok) return answer;
  const items = (answer.value as { items?: unknown } | null)?.items;
  const offers = Array.isArray(items) && items.length <= MAX_LISTED ? items.map(remoteOffer) : [null];
  return offers.every((o) => o !== null) ? { ok: true, offers: offers as KitOfferFacts[] } : { ok: false, problem: "refused" };
}

const log = (actor: Actor, kind: "kit_client.added" | "kit_client.add_failed" | "kit_client.removed" | "kit_client.checked" | "kit_client.offered", client: { id: string; name: string; address: string }, details: Record<string, string> = {}) =>
  audit(actor, { kind, object: { type: "workspace", id: client.id, name: client.name }, details: { host: new URL(client.address).host, ...details } });

/** The origin of an address a person typed, or an Error that says what is wrong with it. */
export function clientAddress(value: unknown): string {
  const raw = typeof value === "string" && value.length <= 300 ? value.trim() : "";
  const problem = outboundUrlProblem(raw);
  if (problem) throw new Error(problem);
  const url = new URL(raw);
  if (url.pathname !== "/" || url.search || url.hash) throw new Error("Give only the address of their Ziffr, such as https://numbers.example.com.");
  return url.origin;
}

/** Keeps a client of another Installation. The key is tried first, and only a kits:offer key gets an answer. */
export async function addRemoteClient(actor: Actor, input: { name: unknown; address: unknown; key: unknown }): Promise<{ id: string }> {
  assertManages(actor);
  await assertPartnerFeatures(actor);
  await assertNotMadeUp(actor, "add a client");
  const name = typeof input?.name === "string" ? input.name.replace(/[\p{Cc}\p{Cf}]/gu, "").trim() : "";
  if (!name || name.length > 80) throw new Error("Give the client a name of at most 80 characters.");
  const address = clientAddress(input.address);
  const key = typeof input.key === "string" ? input.key.trim() : "";
  if (!/^[\x21-\x7e]{20,200}$/.test(key)) throw new Error("That is not an Access Key. Paste the whole key.");
  if (!secretsKey()) throw new Error("This server has no key to seal secrets with (ZIFFR_SECRETS_KEY), so it keeps no client's key.");
  const had = await db().from("partner_remote_clients").select("name").eq("workspace_id", actor.workspaceId);
  if (had.error) throw new Error("The client could not be added.");
  if (had.data.length >= MAX_REMOTE_CLIENTS) throw new Forbidden(`At most ${MAX_REMOTE_CLIENTS} clients on other Installations.`);
  if (had.data.some((c) => c.name === name)) throw new Forbidden("You have a client of that name already.");
  const id = randomUUID();
  const read = await readOffers(actor, { address, key });
  if (!read.ok) {
    await log(actor, "kit_client.add_failed", { id, name, address }, { result: read.problem });
    throw new Error(read.problem === "key_refused" ? "That key is not taken there. It has to be an Access Key with only the scope kits:offer, made by an Owner or Admin." : REMOTE_PROBLEM_WORDS[read.problem]);
  }
  const made = await db().from("partner_remote_clients").insert({ id, workspace_id: actor.workspaceId, name, origin: address, sealed_key: sealSecret(key, context(actor.workspaceId, id)), offers: read.offers, checked_at: new Date().toISOString(), added_by: actor.personId });
  if (made.error?.code === "23505") throw new Forbidden("You have a client of that name already.");
  if (made.error) throw new Error("The client could not be added.");
  await log(actor, "kit_client.added", { id, name, address });
  return { id };
}

/** What a client's key is sealed for: this row of this Workspace, so it opens nowhere else. */
const context = (workspaceId: string, id: string) => `partner-client:${workspaceId}:${id}`;

/** The Remote Clients by name, with what the last call told. `kept` skips the partner features check, so they can still be removed. */
export async function listRemoteClients(actor: Actor, { kept = false }: { kept?: boolean } = {}): Promise<RemoteClient[]> {
  assertManages(actor);
  if (!kept) await assertPartnerFeatures(actor);
  // The sealed key is not selected: nothing listed can carry it.
  const { data, error } = await db().from("partner_remote_clients").select("id, name, origin, offers, problem, checked_at, added_at").eq("workspace_id", actor.workspaceId).order("name");
  if (error) throw new Error("The clients could not be read.");
  return (data ?? []).map((r) => ({ id: r.id as string, name: r.name as string, address: r.origin as string, addedAt: r.added_at as string, checkedAt: r.checked_at as string | null, problem: r.problem as RemoteProblem | null, offers: r.offers as KitOfferFacts[] }));
}

/** One Remote Client of the acting Workspace with its key opened, for a call. */
async function opened(actor: Actor, clientId: unknown) {
  const found = await db().from("partner_remote_clients").select("id, name, address:origin, sealed_key, offers").eq("id", uuid(clientId)).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (found.error) throw new Error("The client could not be read.");
  if (!found.data) throw new Forbidden();
  const row = found.data as { id: string; name: string; address: string; sealed_key: string; offers: KitOfferFacts[] };
  const key = openSecretRotating(row.sealed_key, context(actor.workspaceId, row.id));
  if (!key) throw new Error("The client's key cannot be opened on this server. Remove the client and add it again.");
  if (key.stale) await db().from("partner_remote_clients").update({ sealed_key: sealSecret(key.plain, context(actor.workspaceId, row.id)) }).eq("id", row.id).eq("sealed_key", row.sealed_key);
  return { ...row, key: key.plain };
}

/** Writes what a call told. */
async function keep(id: string, told: { offers?: KitOfferFacts[]; problem: RemoteProblem | null }) {
  const { error } = await db().from("partner_remote_clients").update({ ...told, checked_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error("The client could not be updated.");
}

/** Asks the client's Installation what became of the offers this key sent. */
export async function checkRemoteClient(actor: Actor, clientId: unknown): Promise<{ problem: RemoteProblem | null }> {
  assertManages(actor);
  await assertPartnerFeatures(actor);
  const client = await opened(actor, clientId);
  const read = await readOffers(actor, client);
  await keep(client.id, read.ok ? { offers: read.offers, problem: null } : { problem: read.problem });
  await log(actor, "kit_client.checked", client, { result: read.ok ? "ok" : read.problem });
  return { problem: read.ok ? null : read.problem };
}

/** Offers one version of the partner's own library to a Remote Client, with its flows. Their Owner or Admin accepts it there. */
export async function offerToRemoteClient(actor: Actor, versionId: unknown, clientId: unknown): Promise<KitOfferFacts> {
  assertManages(actor);
  await assertPartnerFeatures(actor);
  const found = await db().from("partner_kit_versions").select("file, flows").eq("id", uuid(versionId)).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (found.error) throw new Error("The library could not be read.");
  if (!found.data) throw new Forbidden();
  const client = await opened(actor, clientId);
  const flows = flowTexts(found.data.flows as StoredFlow[] | null);
  const answer = await call(actor, client, "POST", 201, JSON.stringify({ pack: found.data.file, ...(flows && Object.keys(flows).length ? { flows } : {}) }));
  const offer = answer.ok ? remoteOffer(answer.value) : null;
  const problem: RemoteProblem | null = offer ? null : answer.ok ? "refused" : answer.problem;
  // The new offer replaces a waiting one of the same kit, there as here.
  await keep(client.id, offer ? { offers: [offer, ...client.offers.map((o) => (o.packId === offer.packId && o.state === "open" ? { ...o, state: "withdrawn" as const } : o))].slice(0, MAX_LISTED), problem: null } : { problem });
  await log(actor, "kit_client.offered", client, { result: problem ?? "ok", ...(offer ? { pack: offer.packId, version: offer.version } : {}) });
  if (!offer) throw new Error(REMOTE_PROBLEM_WORDS[problem!]);
  return offer;
}

/** Forgets a Remote Client and its key. What it was offered stays with it. Needs no partner features. */
export async function removeRemoteClient(actor: Actor, clientId: unknown): Promise<void> {
  assertManages(actor);
  const { data, error } = await db().from("partner_remote_clients").delete().eq("id", uuid(clientId)).eq("workspace_id", actor.workspaceId).select("id, name, address:origin").maybeSingle();
  if (error) throw new Error("The client could not be removed.");
  if (!data) throw new Forbidden();
  await log(actor, "kit_client.removed", data as { id: string; name: string; address: string });
}
