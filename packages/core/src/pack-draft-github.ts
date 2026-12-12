// A Pack file from GitHub (spec 0073, ticket 12; GLOSSARY: Pack Draft, Pack): a creator imports one public file as a
// new draft, and later asks whether it changed. From the fetched text on it is an upload (pack-draft-upload.ts): the
// same size limit, checks, list of changes and replacing. Nothing is fetched unless the creator asks, and nothing is
// published. Ziffr holds no GitHub account or token.
// Security: who may have drafts is checked before anything else, so the demo and a switched-off Installation send
// nothing. The address is untrusted: pack-draft-github-address.ts judges it and builds the one address that is read, on
// one host, through the guarded outbound request (https, public addresses, no redirect, size and time limits). A failed
// read says no more than that the file could not be read. Reads are counted by the hour, for each person and for the
// whole Installation. The file and the offer go only to the draft's creator.
import { createHash } from "node:crypto";
import { type Actor, Refused } from "./actor";
import { db } from "./db";
import { outboundRequest } from "./outbound-request";
import { PACK_LIMITS } from "./pack";
import { GITHUB_ADDRESS_WORDS, parseGithubFileAddress } from "./pack-draft-github-address";
import { comparePackDraftUpload, type PackDraftOffer, type PackDraftUploaded, uploadPackDraft } from "./pack-draft-upload";
import { assertMayHaveDrafts, readPackDraft } from "./pack-drafts";

/** How many files one person may have read from GitHub in an hour. */
export const GITHUB_READS_PER_HOUR = 30;
/** How many files the whole Installation reads from GitHub in an hour, so that many accounts together stay bounded. */
export const GITHUB_READS_PER_HOUR_ALL = 500;

/** What is said when GitHub answered but gave no file Ziffr takes. */
export const GITHUB_UNREADABLE = "The file could not be read. It has to be a public file of at most 1 MiB on GitHub.";
/** What is said when the request got no answer at all, or the Installation's reads for the hour are used up. */
export const GITHUB_UNREACHABLE = "The file could not be read: this Installation could not reach GitHub.";

/** What GitHub's file turns out to be for a draft, with its text to hand back when replacing it or adding it as a new
 * draft; a file with problems comes with no text. */
export type PackDraftFromGithub = { offer: PackDraftOffer; text: string };

/** Whether one more read may be counted against this key this hour, and counts it if so. Counted in the table of hourly
 * limits the database already has (claim_inbound_email), under keys of its own; a database that does not answer reads
 * nothing. */
async function claim(what: string, limit: number): Promise<boolean> {
  const key = createHash("sha256").update(`ziffr-pack-github:${what}`).digest("hex");
  const { data, error } = await db().rpc("claim_inbound_email", { p_key: key, p_limit: limit });
  if (error) throw new Error("GitHub cannot be asked right now. Try again in a minute.");
  return data === true;
}

/** Counts one more read, or refuses. The person's own count comes first, so that a person past it uses up nothing of
 * the Installation's; the Installation's refusal says nothing of what others do. */
async function claimRead(actor: Actor): Promise<void> {
  if (!(await claim(actor.personId, GITHUB_READS_PER_HOUR))) {
    throw new Refused(`You had ${GITHUB_READS_PER_HOUR} files read from GitHub in the last hour. Try again later.`);
  }
  if (!(await claim("all", GITHUB_READS_PER_HOUR_ALL))) throw new Refused(GITHUB_UNREACHABLE);
}

/** The text of the file at an address this module built. */
async function readFile(actor: Actor, raw: string): Promise<string> {
  await claimRead(actor);
  let answer;
  try {
    // No private address and no operator's list: GitHub is on the public network.
    answer = await outboundRequest(new URL(raw), { method: "GET", maxBytes: PACK_LIMITS.bytes });
  } catch {
    throw new Refused(GITHUB_UNREACHABLE);
  }
  // A replacement character stands for bytes that are no UTF-8; an upload refuses those too.
  if (answer.status !== 200 || answer.tooBig || answer.body.includes("�")) throw new Refused(GITHUB_UNREADABLE);
  // A byte order mark is dropped, as a browser drops it from an uploaded file.
  return answer.body.replace(/^﻿/, "");
}

/** Makes a new draft of a public file on GitHub, which keeps the address, or says what is wrong with the file and makes
 * none. */
export async function importPackDraftFromGithub(actor: Actor, address: string): Promise<PackDraftUploaded> {
  assertMayHaveDrafts(actor);
  const file = parseGithubFileAddress(address);
  if (!file) throw new Refused(GITHUB_ADDRESS_WORDS);
  return uploadPackDraft(actor, await readFile(actor, file.raw), file.address);
}

/** Reads one of the actor's drafts' file on GitHub again, at their request, and compares it with the draft. Changes
 * nothing: replacing the draft is the same step as after an upload. */
export async function checkPackDraftOnGithub(actor: Actor, id: string): Promise<PackDraftFromGithub> {
  const draft = await readPackDraft(actor, id);
  // Judged again: what the database holds decides a request no more freely than what a person types.
  const file = parseGithubFileAddress(draft.githubAddress);
  if (!file) throw new Refused("This Starter Kit Draft was not imported from GitHub.");
  const text = await readFile(actor, file.raw);
  const offer = await comparePackDraftUpload(actor, id, text);
  return { offer, text: offer.kind === "problems" ? "" : text };
}
