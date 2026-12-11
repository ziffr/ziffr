// Access Word (GLOSSARY: Access Word, Showcase Visit; spec 0098 ticket 5, #2570): the words a visitor types on a Showcase Installation's
// front page to open one Showcase without an account. A word belongs to one Showcase and starts as one made-up person of it; a match
// makes an ordinary Showcase session (showcase-visit.ts), so the visit after the front page is the one that exists.
// SECURITY: `openWithWord` is the only door a word opens, and the one place anonymous input meets the database here. It answers null,
// one answer, for an unknown word, a wrong shape, an expired or revoked word, a person who has left, Showcases switched off, an
// address that has typed too many wrong words, and no address at all; it never throws and never says why. Only a SHA-256 of the
// word is stored (it has about 100 random bits, so there is nothing to guess); the stored and the given hash are compared in constant
// time. The word itself is shown once, when it is made, and written nowhere: not in the audit, not in a log, not in a failure note.
// A wrong word is noted against a hash of the network address (never the address); past the limit each further wrong try renews the
// hour: a rising wait. Only wrong tries are counted, and a right word still opens while the address waits, so one noisy visitor on a
// shared office or café address cannot lock the others out (the word has 100 random bits: a block adds nothing against guessing, it
// only slows the noise). A word is made into at most 20 sessions an hour, and one address into at most 10 (in the database).
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { Refused } from "./actor";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { assertInstallationAdmin, recordInstallationEvent, type InstallationActor } from "./installation-admins";
import { noteWrongTry } from "./showcase-keys";
import { checkWork, useWork, workBits } from "./showcase-work";
import { ShowcaseRefused, showcasesAreOn } from "./showcase-switch";
import { SESSION_HOURS, type ShowcaseEntry } from "./showcase-visit";

/** The one answer for every word that does not open anything. */
export const ACCESS_WORD_DOES_NOT_OPEN = "That word does not open anything.";
/** Days a word lasts when none is asked for (owner, 2026-12-09), and the most. */
export const ACCESS_WORD_DEFAULT_DAYS = 30;
/** The most days a word may last. */
export const ACCESS_WORD_MAX_DAYS = 365;
/** Wrong words one network address may type in an hour before every try from it is refused (Installation Setting ZIFFR_SHOWCASE_WRONG_WORDS_PER_HOUR). */
export const ACCESS_WORD_WRONG_PER_HOUR = 10;
/** Words one Showcase may have live at once. */
const MAX_LIVE_WORDS = 25;
const DAY = 86_400_000;
const SHOWCASE_ID = /^[a-z][a-z0-9-]{0,39}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Letters and digits without the ones that are mixed up when read aloud or typed on a phone (no i, l, o, 0, 1). */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const GROUPS = 5;
const GROUP = 4;
const hashOf = (normalised: string) => createHash("sha256").update(`ziffr-access-word:${normalised}`).digest("hex");

/** What a person typed, made ready to compare: lowercase, without spaces and hyphens. Null when it cannot be a word (empty or far too long). */
export function normaliseAccessWord(typed: unknown): string | null {
  if (typeof typed !== "string" || typed.length > 80) return null;
  const n = typed.toLowerCase().replace(/[\s-]+/g, "");
  return /^[a-z0-9]{20,64}$/.test(n) ? n : null;
}

/** A fresh word, 20 random characters in five groups of four (about 100 bits), easy to read out and to type on a phone. */
export function newAccessWord(): string {
  const groups: string[] = [];
  for (let g = 0; g < GROUPS; g++) groups.push(Array.from({ length: GROUP }, () => ALPHABET[randomInt(ALPHABET.length)]).join(""));
  return groups.join("-");
}

/** An Access Word as the operator sees it in a list: never the word or its hash. */
export type AccessWordInfo = { id: string; showcase: string; label: string; person: string; expiresAt: string; revoked: boolean; lastUsedAt: string | null; uses: number; createdAt: string; lookupTag: string | null };

/** Makes a word for one Showcase, opening as one made-up person of it. Only an Installation Admin, only where Showcases are on. Returns
 * the word, once: nothing keeps it. `days` is 1 to 365 (default 30). Logged in the Workspace's Audit Log and the Installation's own. */
export async function makeAccessWord(actor: InstallationActor, input: { showcase: string; workspaceSlug: string; email: string; label: string; days?: number; lookupTag?: string }): Promise<{ id: string; word: string; expiresAt: string; person: string; workspace: string }> {
  await assertInstallationAdmin(actor);
  return issueAccessWord(actor, input);
}

/** Makes the word once the caller has decided the actor may (an Installation Admin above, a Partner's key or Builder in
 * showcase-word-api.ts, which checks the Showcase is the Partner's own). Everything about the Showcase and the person is checked here. */
export async function issueAccessWord(actor: InstallationActor, input: { showcase: string; workspaceSlug: string; email: string; label: string; days?: number; lookupTag?: string }): Promise<{ id: string; word: string; expiresAt: string; person: string; workspace: string }> {
  if (!(await showcasesAreOn())) throw new ShowcaseRefused("Showcases are switched off on this Installation (ZIFFR_SHOWCASES).");
  if (typeof input?.showcase !== "string" || !SHOWCASE_ID.test(input.showcase)) throw new ShowcaseRefused("That is not a Showcase id.");
  const label = String(input.label ?? "").trim();
  if (!label || label.length > 80 || /[\u0000-\u001f\u007f]/.test(label)) throw new Refused("A word needs a name of at most 80 characters, for your own list.");
  const lookupTag = input.lookupTag === undefined ? null : String(input.lookupTag);
  if (lookupTag !== null && !/^[A-Za-z0-9._:/+-]{1,64}$/.test(lookupTag)) throw new Refused("A lookup tag is up to 64 letters, digits and . _ : / + - (no @: it must not name a person).");
  const days = input.days ?? ACCESS_WORD_DEFAULT_DAYS;
  if (!Number.isInteger(days) || days < 1 || days > ACCESS_WORD_MAX_DAYS) throw new Refused(`A word lasts 1 to ${ACCESS_WORD_MAX_DAYS} days.`);
  const { data: ws } = await db().from("workspaces").select("id, name").eq("showcase_id", input.showcase).eq("showcase_slug", String(input.workspaceSlug).slice(0, 40)).maybeSingle();
  if (!ws) throw new ShowcaseRefused("That Showcase has no such Workspace.");
  const { data: who } = await db().from("profiles").select("id, name, auth_user_id, contact_workspace, erased_at, email, made_up_in").eq("made_up_in", ws.id).ilike("email", String(input.email).slice(0, 200)).maybeSingle();
  // The same test as the visit's own: a made-up person, never reachable, of a Workspace that carries this Showcase's mark.
  const { data: visitable } = who ? await db().rpc("showcase_visitable", { p_person: who.id, p_showcase: input.showcase }) : { data: null };
  if (!who || visitable !== ws.id) throw new ShowcaseRefused("That person is not a made-up person of that Showcase.");
  const now = new Date().toISOString();
  const { count } = await db().from("showcase_access_words").select("id", { count: "exact", head: true }).eq("showcase_id", input.showcase).is("revoked_at", null).gt("expires_at", now);
  if ((count ?? 0) >= MAX_LIVE_WORDS) throw new ShowcaseRefused(`A Showcase has at most ${MAX_LIVE_WORDS} live words. Revoke one first.`);
  const word = newAccessWord();
  // A word never outlives its Showcase (decision 34); a Showcase made by the command line has no record and no earlier end.
  const { data: record } = await db().from("showcases").select("expires_at").eq("showcase_id", input.showcase).maybeSingle();
  const ends = record?.expires_at ? Math.min(Date.now() + days * DAY, new Date(record.expires_at as string).getTime()) : Date.now() + days * DAY;
  if (ends <= Date.now()) throw new ShowcaseRefused("That Showcase has run out. Extend it first.");
  const expiresAt = new Date(ends).toISOString();
  const { data: row, error } = await db().from("showcase_access_words").insert({
    showcase_id: input.showcase, label, word_hash: hashOf(normaliseAccessWord(word) as string), person_id: who.id, lookup_tag: lookupTag, made_by: actor.personId.slice(0, 64), expires_at: expiresAt, created_at: now,
  }).select("id").single();
  if (error || !row) throw new ShowcaseRefused("The word could not be made.");
  await recordAudit(ws.id as string, actor.personId, { kind: "showcase.word_made", object: { type: "person", id: who.id as string, name: who.name as string } });
  await recordInstallationEvent(actor.personId, "showcase.word_made", `${input.showcase}: ${label}`);
  return { id: row.id as string, word, expiresAt, person: who.name as string, workspace: ws.name as string };
}

/** The words of one Showcase, newest first; never a word or its hash. Only an Installation Admin. */
export async function listAccessWords(actor: InstallationActor, showcase: string): Promise<AccessWordInfo[]> {
  await assertInstallationAdmin(actor);
  return readAccessWords(showcase);
}

/** The list, once the caller has decided the actor may see this Showcase's words (see `issueAccessWord`). */
export async function readAccessWords(showcase: string): Promise<AccessWordInfo[]> {
  if (typeof showcase !== "string" || !SHOWCASE_ID.test(showcase)) throw new ShowcaseRefused("That is not a Showcase id.");
  const { data } = await db().from("showcase_access_words").select("id, showcase_id, label, lookup_tag, expires_at, revoked_at, last_used_at, uses, created_at, profiles!showcase_access_words_person_id_fkey(name)").eq("showcase_id", showcase).order("created_at", { ascending: false }).limit(200);
  return (data ?? []).map((r) => ({
    id: r.id as string, showcase: r.showcase_id as string, label: r.label as string, person: String((r.profiles as unknown as { name?: string } | null)?.name ?? ""),
    expiresAt: r.expires_at as string, revoked: Boolean(r.revoked_at), lastUsedAt: (r.last_used_at as string | null) ?? null, uses: Number(r.uses ?? 0), createdAt: r.created_at as string, lookupTag: (r.lookup_tag as string | null) ?? null,
  }));
}

/** Revokes a word at once, and ends every session it opened (and no other). Only an Installation Admin. A word that is not there, and
 * a revoked one, change nothing and give no more away. */
export async function revokeAccessWord(actor: InstallationActor, id: string): Promise<void> {
  await assertInstallationAdmin(actor);
  await endAccessWord(actor, id);
}

/** Revokes the word and ends its sessions, once the caller has decided the actor may (see `issueAccessWord`). */
export async function endAccessWord(actor: InstallationActor, id: string, onlyShowcases?: readonly string[]): Promise<void> {
  if (typeof id !== "string" || !UUID.test(id)) throw new Refused("No such word.");
  const { data: w } = await db().from("showcase_access_words").select("id, showcase_id, person_id, revoked_at").eq("id", id).maybeSingle();
  if (!w || (onlyShowcases && !onlyShowcases.includes(w.showcase_id as string))) throw new Refused("No such word.");
  if (!w.revoked_at) {
    const at = new Date().toISOString();
    const { error } = await db().from("showcase_access_words").update({ revoked_at: at }).eq("id", id).is("revoked_at", null);
    if (error) throw new Error("The word could not be revoked.");
    await db().from("showcase_visit_sessions").update({ revoked_at: at }).eq("word_id", id).is("revoked_at", null);
    const { data: p } = await db().from("profiles").select("name, made_up_in").eq("id", w.person_id).maybeSingle();
    if (p?.made_up_in) await recordAudit(p.made_up_in as string, actor.personId, { kind: "showcase.word_revoked", object: { type: "person", id: w.person_id as string, name: String(p.name ?? "") } });
    await recordInstallationEvent(actor.personId, "showcase.word_revoked", w.showcase_id as string);
  }
}

async function wrongWordLimit(): Promise<number> {
  const { data } = await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASE_WRONG_WORDS_PER_HOUR").maybeSingle();
  const n = Number(String(data?.value ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : ACCESS_WORD_WRONG_PER_HOUR;
}

/** Opens a Showcase with the word a visitor typed: a session of the word's one person, or null, one answer, for everything else (see
 * the top of this file). `address` is the connecting address the server's own proxy wrote (installation-address.ts `connectingAddress`);
 * with none, the answer is no, and nothing is noted against anyone. */
export async function openWithWord(typed: unknown, opts: { address: string | null | undefined; work?: { challenge: unknown; nonce: unknown } }): Promise<ShowcaseEntry | null> {
  const started = Date.now();
  const entry = await tryWord(typed, opts);
  // The same time for every refusal (spec 0101 decision 34): whatever the reason, the answer is not sent before the floor, so an
  // unknown, expired, revoked, suspended or torn-down word cannot be told apart by how long the answer took.
  if (!entry) await new Promise((r) => setTimeout(r, Math.max(0, ANSWER_FLOOR_MS - (Date.now() - started))));
  return entry;
}

/** The least time a refusal takes, in milliseconds (the slowest path, a wrong word that is noted, takes well under it). */
export const ANSWER_FLOOR_MS = 400;
// Note: the floor is a minimum. Under a slow database a failing word may take longer than 400 ms, and how much longer can differ by
// reason (a word that is found takes more steps than one that is not), so the floor hides the reason only while the database is quick.

async function tryWord(typed: unknown, opts: { address: string | null | undefined; work?: { challenge: unknown; nonce: unknown } }): Promise<ShowcaseEntry | null> {
  try {
    // The lever, when it is pulled: a form without a solved puzzle is a refusal like any other, and is not counted against the address.
    const bits = await workBits();
    if (bits > 0 && (!checkWork(opts.work?.challenge, opts.work?.nonce, bits) || !(await useWork(String(opts.work?.challenge))))) return null;
    if (typeof opts?.address !== "string" || opts.address.length === 0) return null;
    const limit = await wrongWordLimit();
    const addressKey = hashOf(`address:${opts.address.slice(0, 64)}`);
    // The wait is never a reason to refuse a right word; it only renews on wrong ones.
    const noteWrong = noteWrongTry(addressKey, limit);
    if (!(await showcasesAreOn())) return null;
    const word = normaliseAccessWord(typed);
    const given = hashOf(word ?? "");
    // The same lookup and the same comparison for every input, a word of the wrong shape included (it looks up the hash of nothing), so
    // none takes longer or shorter than another.
    const { data: k } = await db().from("showcase_access_words").select("word_hash").eq("word_hash", given).maybeSingle();
    const same = timingSafeEqual(Buffer.from(given, "hex"), Buffer.from((k?.word_hash as string | undefined) ?? "0".repeat(64), "hex"));
    if (!word || !k || !same) return await noteWrong();
    const secret = randomBytes(32).toString("base64url");
    const { data, error } = await db().rpc("showcase_word_redeem", { p_hash: given, p_session_hash: createHash("sha256").update(secret).digest("hex"), p_hours: SESSION_HOURS, p_address_key: addressKey });
    const row = (data as { person_id: string; workspace_id: string; showcase_id: string; expires_at: string; made_by: string }[] | null)?.[0];
    // An expired, revoked or emptied word is no more a wrong guess than a right word is: it is not counted, so a firm in a loop is not locked out.
    if (error || !row) return null;
    await recordAudit(row.workspace_id, row.person_id, { kind: "showcase.word_opened", object: { type: "person", id: row.person_id } });
    // Nothing identifying the visitor is kept: not the address, not a hash of it (the Installation audit has no use for either).
    await recordInstallationEvent(row.made_by, "showcase.word_opened", row.showcase_id);
    return { secret, personId: row.person_id, workspaceId: row.workspace_id, showcase: row.showcase_id, expiresAt: row.expires_at };
  } catch {
    // Any failure to ask is no.
    return null;
  }
}
