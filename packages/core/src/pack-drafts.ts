// Pack Drafts (spec 0073, ticket 1; GLOSSARY: Pack Draft): a Pack a person is making. A draft keeps the Pack's file as
// exact text, sealed with the Workspace Key (spec 0028), so that what comes out is what went in; the Pack's name
// (sealed too) and version stand beside it, so that the list opens no document. A draft imported from GitHub keeps the
// file's address (sealed too). The database deletes a person's drafts when their membership of the Workspace ends.
// Visibility: a draft is its creator's alone. Every operation picks rows by the actor's Workspace AND the actor as their
// creator, so for anyone else, an Owner included, a draft does not exist. Nothing for Access Keys, Guests or the demo.
import { randomUUID } from "node:crypto";
import { type Actor, can, Forbidden, Refused } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { checkPack, PACK_LIMITS } from "./pack";
import { GITHUB_ADDRESS_WORDS, parseGithubFileAddress } from "./pack-draft-github-address";
import { statusIn, type PackDraftStatus } from "./pack-draft-status";
import { openRows, sealRow } from "./sealed-columns";

/** The bounds of Pack Drafts: bytes of one draft's text, and drafts one person has (the database holds the count too). */
export const PACK_DRAFT_LIMITS = { bytes: PACK_LIMITS.bytes, perPerson: 20 } as const;

/** What is said when a draft is no longer as it was when someone looked at what would replace it. */
export const PACK_DRAFT_CHANGED = "Your draft changed since you saw this list, so nothing was replaced. Upload the file again.";

/** The database's code for a draft over the count a person may have (migration 20270303090000). */
const TOO_MANY_CODE = "ZF4Q1";
/** The database's code for a draft of someone who may have none by now (migration 20270303090100). */
const NO_MEMBER_CODE = "ZF4Q2";

/** Whether this Installation has Pack Drafts: a server switch, off unless `ZIFFR_PACK_DRAFTS` is "1", until spec 0073 is
 * whole. */
export function packDraftsOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.ZIFFR_PACK_DRAFTS === "1";
}

/** Which Workspace thing each item of a draft's document was copied from, by the item's key: ids only. */
export type PackDraftSources = Record<string, number | string>;

/** The Offers each item of a draft was made from, by the item's key: ids only, kept on the server when the item is taken, never written into the Pack file.
 * What a draft may hand out is asked of these again (spec 0100), not of what the item was taken from, which may have changed or gone since. */
export type PackDraftOffered = Record<string, number[]>;

/** The record of Offers for the items that are still in a draft: an entry of an item no longer there goes, any other stays whatever else changed. */
export function offeredKept(offered: PackDraftOffered, keys: ReadonlySet<string>): PackDraftOffered {
  return Object.fromEntries(Object.entries(offered).filter(([key, ids]) => keys.has(key) && ids.length > 0));
}

/** A draft as My Packs lists it: no more of the document than its name and version, either null when it cannot be read,
 * whether it can be checked on GitHub (the address itself stays on the server), whether a version of it was ever
 * published, and where its publishing stands (null for one never handed over; the Status Key stays on the server). */
export type PackDraftSummary = { id: string; name: string | null; version: string | null; fromGithub: boolean; updatedAt: string; published: boolean; publish: PackDraftStatus | null };

/** A whole draft, for its creator only: the document is exactly the text last saved, `githubAddress` the file it was
 * imported from, or null. */
export type PackDraft = { id: string; document: string; takenFrom: PackDraftSources; offered: PackDraftOffered; githubAddress: string | null; updatedAt: string };

/** Whether the actor may have Pack Drafts at all: an Owner, Admin or Member in person, on an Installation that has them. */
export function mayHavePackDrafts(actor: Actor): boolean {
  return packDraftsOn() && !(actor as { key?: unknown }).key && can(actor, "create");
}

/** Refuses everyone who may have no drafts. The demo keeps none and says so first, whether the switch is on or not. */
export function assertMayHaveDrafts(actor: Actor): void {
  refuseInDemo(actor);
  if (!mayHavePackDrafts(actor)) throw new Forbidden();
}

/** A draft's id as it came from a browser, held to the shape of one before it reaches the database. */
function draftId(id: unknown): string {
  if (typeof id !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw new Forbidden();
  return id;
}

/** Why a text can be no draft whatever it says, or null: it is no text, too large, or not made of whole characters. The
 * size is looked at before anything reads the text. */
export function draftTextFault(document: unknown): string | null {
  if (typeof document !== "string") return "A Starter Kit Draft takes the text of a Starter Kit file.";
  // Never more bytes than characters, so a far too long text is refused before its bytes are counted.
  if (document.length > PACK_DRAFT_LIMITS.bytes || Buffer.byteLength(document, "utf8") > PACK_DRAFT_LIMITS.bytes) {
    return "A Starter Kit Draft holds at most 1 MiB.";
  }
  // Half of a surrogate pair would not come back as it went in.
  if (/\p{Cs}/u.test(document)) return "This file holds characters that are no text.";
  return null;
}

/** An untrusted document held to a draft's rules, size first: text of at most 1 MiB that passes the Pack's checks.
 * Answers the text as it came, with the name and version it says. */
export function checkedDraftDocument(input: unknown): { document: string; name: string; version: string } {
  const fault = draftTextFault(input);
  if (fault) throw new Refused(fault);
  const document = input as string;
  const checked = checkPack(document);
  if (!checked.ok) {
    const first = checked.problems[0];
    throw new Refused(`This is no Starter Kit Ziffr can keep. ${first.path ? `${first.path}: ` : ""}${first.message}`);
  }
  return { document, name: checked.pack.name, version: checked.pack.version };
}

/** Whether a draft's record of its publishing names a published version. Only this yes or no leaves the server. */
function wasPublished(publishing: unknown): boolean {
  if (typeof publishing !== "string") return false;
  try {
    return !!(JSON.parse(publishing) as { published?: unknown } | null)?.published;
  } catch {
    return false;
  }
}

/** The actor's own Pack Drafts in this Workspace, newest first. Only name, version, time, whether it came from GitHub,
 * whether it was published and where publishing stands leave: see PackDraftSummary. */
export async function listPackDrafts(actor: Actor): Promise<PackDraftSummary[]> {
  assertMayHaveDrafts(actor);
  // The documents are not read at all.
  const { data, error } = await db().from("pack_drafts").select("id, name, version, github_address, publishing, publish_status, updated_at")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId)
    .order("created_at", { ascending: false }).order("id");
  if (error) throw error;
  const rows = await openRows("pack_drafts", actor.workspaceId, data);
  return rows.map((r) => ({
    id: r.id as string, name: r.name as string | null, version: r.version as string | null,
    fromGithub: typeof r.github_address === "string", updatedAt: r.updated_at as string, published: wasPublished(r.publishing), publish: statusIn(r.publish_status),
  }));
}

/** One of the actor's own drafts, whole. Anyone else's is Forbidden, as one that does not exist. */
export async function readPackDraft(actor: Actor, id: string): Promise<PackDraft> {
  assertMayHaveDrafts(actor);
  const { data, error } = await db().from("pack_drafts").select("id, document, taken_from, offered_ids, github_address, updated_at")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", draftId(id));
  if (error) throw error;
  const [row] = await openRows("pack_drafts", actor.workspaceId, data);
  if (!row) throw new Forbidden();
  if (typeof row.document !== "string") throw new Refused("This Starter Kit Draft cannot be read.");
  return {
    id: row.id as string, document: row.document, takenFrom: row.taken_from as PackDraftSources, offered: cleanOffered(row.offered_ids),
    githubAddress: row.github_address as string | null, updatedAt: row.updated_at as string,
  };
}

/** The stored record of Offers, held to its shape: an object of lists of whole numbers. */
function cleanOffered(value: unknown): PackDraftOffered {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, (Array.isArray(v) ? v : []).filter((n): n is number => Number.isSafeInteger(n))] as const).filter(([, ids]) => ids.length));
}

/** Makes a draft of the actor's own from the text of a Pack file, checked here on the server. `takenFrom` is written by
 * the core for items copied from the Workspace (spec 0073, ticket 3), never from what a browser sends. `githubAddress`
 * is the file on GitHub it was imported from, held to the same rules as a typed one. */
export async function createPackDraft(actor: Actor, document: string, takenFrom: PackDraftSources = {}, githubAddress?: string, offered: PackDraftOffered = {}): Promise<{ id: string }> {
  assertMayHaveDrafts(actor);
  const checked = checkedDraftDocument(document);
  const address = githubAddress === undefined ? null : parseGithubFileAddress(githubAddress)?.address;
  if (address === undefined) throw new Refused(GITHUB_ADDRESS_WORDS);
  const id = randomUUID();
  const row = await sealRow("pack_drafts", actor.workspaceId, { id, workspace_id: actor.workspaceId, person_id: actor.personId, taken_from: takenFrom, offered_ids: offered, ...checked, github_address: address });
  const { error } = await db().from("pack_drafts").insert(row);
  if (error?.code === TOO_MANY_CODE) {
    throw new Refused(`You have ${PACK_DRAFT_LIMITS.perPerson} Starter Kit Drafts, the most one person may have. Delete one first.`);
  }
  // Removed from the Workspace, or made a Guest, since the request began.
  if (error?.code === NO_MEMBER_CODE) throw new Forbidden();
  if (error) throw error;
  return { id };
}

/** Replaces the document of one of the actor's own drafts with another text of a Pack file, checked as a new one.
 * `takenFrom`, when given, replaces the record of where its items came from, `offered` the record of the Offers they were made from. With `ifUpdatedAt`, the draft's
 * `updatedAt` as the new text was made from it, only a draft unchanged since then is replaced; `changed` is what is said
 * otherwise. */
export async function replacePackDraft(actor: Actor, id: string, document: string, also: { takenFrom?: PackDraftSources; offered?: PackDraftOffered; ifUpdatedAt?: string; changed?: string } = {}): Promise<void> {
  assertMayHaveDrafts(actor);
  const key = draftId(id);
  const checked = checkedDraftDocument(document);
  const { document: text, name, version } = await sealRow("pack_drafts", actor.workspaceId, { id: key, ...checked });
  let update = db().from("pack_drafts").update({ document: text, name, version, updated_at: new Date().toISOString(), ...(also.takenFrom ? { taken_from: also.takenFrom } : {}), ...(also.offered ? { offered_ids: also.offered } : {}) })
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", key);
  // In the same statement, so that nothing saved in between is written over.
  if (also.ifUpdatedAt !== undefined) update = update.eq("updated_at", also.ifUpdatedAt);
  const { data, error } = await update.select("id");
  if (error) throw error;
  if (!data?.length) {
    if (also.ifUpdatedAt === undefined) throw new Forbidden();
    throw new Refused(also.changed ?? "This draft was saved elsewhere in the meantime. Nothing was saved: look again.");
  }
}

/** Deletes one of the actor's own drafts, for good. */
export async function deletePackDraft(actor: Actor, id: string): Promise<void> {
  assertMayHaveDrafts(actor);
  const { data, error } = await db().from("pack_drafts").delete()
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", draftId(id)).select("id");
  if (error) throw error;
  if (!data?.length) throw new Forbidden();
}
