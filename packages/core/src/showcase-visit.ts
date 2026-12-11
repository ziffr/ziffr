// Showcase Visit (GLOSSARY: Showcase, Showcase Visit; spec 0098, #2400): a made-up person of a Showcase signs in with a one-time link
// that someone with access to the server printed. A made-up profile can never be given a sign-in account (the database refuses
// it), so a visit is not an account: the link and the session are rows of their own, each a random secret kept only as a hash. A
// session belongs to exactly one made-up person and one Showcase; the database re-checks on every read that the person is still
// a made-up member of a Workspace of that Showcase. Nothing here reads or writes a sign-in account.
import { createHash, randomBytes } from "node:crypto";
import { Forbidden } from "./actor";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { assertInstallationAdmin, recordInstallationEvent, type InstallationActor } from "./installation-admins";
import { ShowcaseRefused, showcasesAreOn } from "./showcase-switch";

/** How long a link lives unless the command says otherwise, and the most it may (the database allows an hour). */
export const LINK_MINUTES = 10;
/** How long a Showcase session lasts, from the moment the link is used. Not renewed. */
export const SESSION_HOURS = 8;

const SHOWCASE_ID = /^[a-z][a-z0-9-]{0,39}$/;
/** What a secret looks like: 32 random bytes, base64url. Anything else is refused before it reaches the database. */
const SECRET = /^[A-Za-z0-9_-]{43}$/;

/** Whether a value has the shape of a link's token or a session's secret, so a cookie or an address can be turned away early. */
export const looksLikeShowcaseSecret = (v: unknown): v is string => typeof v === "string" && SECRET.test(v);

/** The hash a secret is kept as. The secret has 256 random bits, so a plain SHA-256 is enough: there is nothing to guess. */
const hashOf = (secret: string): string => createHash("sha256").update(secret).digest("hex");
const newSecret = (): string => randomBytes(32).toString("base64url");

/** A Showcase session as the app uses it. */
export type ShowcaseVisit = { personId: string; showcase: string; expiresAt: string };

/** What the command prints: the link's secret (shown once, never stored) and what it opens. */
export type ShowcaseLink = { token: string; expiresAt: string; person: string; workspace: string; showcase: string };

/** Makes a one-time link for one made-up person of one Workspace of a Showcase. Only an Installation Admin, only where Showcases
 * are on; refuses a person who is not a made-up member of that Showcase's Workspace. Logged in the Workspace's Audit Log and the
 * Installation's own. The secret is returned once and kept only as a hash. */
export async function makeShowcaseLink(actor: InstallationActor, input: { showcase: string; workspaceSlug: string; email: string; minutes?: number }): Promise<ShowcaseLink> {
  await assertInstallationAdmin(actor);
  return issueShowcaseLink(actor, input);
}

/** Makes the link once the caller has decided the actor may (an Installation Admin above; a Partner's Builder or key in
 * showcase-word-api.ts, which checks the Showcase is the Partner's own). The Showcase and the person are checked here. */
export async function issueShowcaseLink(actor: InstallationActor, input: { showcase: string; workspaceSlug: string; email: string; minutes?: number }): Promise<ShowcaseLink> {
  if (!(await showcasesAreOn())) throw new ShowcaseRefused("Showcases are switched off on this Installation (ZIFFR_SHOWCASES).");
  if (typeof input.showcase !== "string" || !SHOWCASE_ID.test(input.showcase)) throw new ShowcaseRefused("That is not a Showcase id.");
  const minutes = input.minutes ?? LINK_MINUTES;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 60) throw new ShowcaseRefused("A link lasts 1 to 60 minutes.");
  const token = newSecret();
  const { data, error } = await db().rpc("showcase_visit_link_make", {
    p_hash: hashOf(token), p_showcase: input.showcase, p_slug: String(input.workspaceSlug).slice(0, 40), p_email: String(input.email).slice(0, 200), p_minutes: minutes, p_by: actor.personId,
  });
  const row = (data as { person_id: string; person_name: string; workspace_id: string; workspace_name: string; expires_at: string }[] | null)?.[0];
  if (error || !row) {
    const why = String(error?.message ?? "");
    if (why.includes("showcase_workspace_unknown")) throw new ShowcaseRefused("That Showcase has no such Workspace.");
    if (why.includes("showcase_person_unknown")) throw new ShowcaseRefused("That person is not a made-up person of that Showcase.");
    if (why.includes("showcase_too_many_links")) throw new ShowcaseRefused("Too many links are waiting for this Showcase; use one or wait a few minutes.");
    throw new ShowcaseRefused("The link could not be made.");
  }
  await recordAudit(row.workspace_id, actor.personId, { kind: "showcase.link_made", object: { type: "person", id: row.person_id, name: row.person_name } });
  await recordInstallationEvent(actor.personId, "showcase.link_made", `${input.showcase}: ${row.person_name}`);
  return { token, expiresAt: row.expires_at, person: row.person_name, workspace: row.workspace_name, showcase: input.showcase };
}

/** The result of using a link: the session's secret (for the cookie, shown to nobody), and where it opens. */
export type ShowcaseEntry = { secret: string; personId: string; workspaceId: string; showcase: string; expiresAt: string };

/** Uses a link, once. Null for anything that is not a live link: unknown, used, expired, or whose person is no longer a made-up
 * member of its Showcase, or Showcases switched off. The line goes to the Workspace's Audit Log and the Installation's own. */
export async function enterShowcase(token: unknown): Promise<ShowcaseEntry | null> {
  if (!looksLikeShowcaseSecret(token)) return null;
  if (!(await showcasesAreOn().catch(() => false))) return null;
  const secret = newSecret();
  const { data, error } = await db().rpc("showcase_visit_redeem", { p_hash: hashOf(token), p_session_hash: hashOf(secret), p_hours: SESSION_HOURS });
  const row = (data as { person_id: string; workspace_id: string; showcase_id: string; expires_at: string; made_by: string }[] | null)?.[0];
  if (error || !row) return null;
  await recordAudit(row.workspace_id, row.person_id, { kind: "showcase.signed_in", object: { type: "person", id: row.person_id } });
  await recordInstallationEvent(row.made_by, "showcase.signed_in", row.showcase_id);
  return { secret, personId: row.person_id, workspaceId: row.workspace_id, showcase: row.showcase_id, expiresAt: row.expires_at };
}

/** The visit a session secret belongs to, or null: not known, over, ended, its person no longer a made-up member of the
 * Showcase, or Showcases switched off. Any failure to ask is no. */
export async function showcaseVisitOf(secret: unknown): Promise<ShowcaseVisit | null> {
  if (!looksLikeShowcaseSecret(secret)) return null;
  try {
    if (!(await showcasesAreOn())) return null;
    const { data, error } = await db().rpc("showcase_visit_check", { p_session_hash: hashOf(secret) });
    const row = (data as { person_id: string; showcase_id: string; expires_at: string }[] | null)?.[0];
    return error || !row ? null : { personId: row.person_id, showcase: row.showcase_id, expiresAt: row.expires_at };
  } catch {
    return null;
  }
}

/** The name the visit shows: the Showcase's Organisation's name, else its id. */
export async function showcaseName(showcase: string): Promise<string> {
  const { data } = await db().from("organisations").select("name").eq("showcase_id", showcase).maybeSingle();
  return String(data?.name ?? showcase);
}

/** Ends a session (Leave the Showcase). Best effort: the cookie goes either way. */
export async function leaveShowcase(secret: unknown): Promise<void> {
  if (!looksLikeShowcaseSecret(secret)) return;
  await db().rpc("showcase_visit_end", { p_session_hash: hashOf(secret) });
}

/** A made-up person of the visit's own Showcase, for the switcher. */
export type ShowcaseVisitPerson = { id: string; name: string; role: string; workspaceId: string; workspaceName: string };

/** The made-up people of the Showcase this session belongs to, and nobody else. Empty for anything that is not a live session. */
export async function showcasePeople(secret: unknown): Promise<ShowcaseVisitPerson[]> {
  if (!looksLikeShowcaseSecret(secret)) return [];
  const { data } = await db().rpc("showcase_visit_people", { p_session_hash: hashOf(secret) });
  return ((data ?? []) as { person_id: string; person_name: string; role: string; workspace_id: string; workspace_name: string }[]).map((r) => ({ id: r.person_id, name: r.person_name, role: r.role, workspaceId: r.workspace_id, workspaceName: r.workspace_name }));
}

/** Becomes another made-up person of the same Showcase: a new session for them, this one ended. Refuses anyone outside it. */
export async function switchShowcasePerson(secret: unknown, personId: unknown): Promise<ShowcaseEntry> {
  if (!looksLikeShowcaseSecret(secret) || typeof personId !== "string" || personId.length > 64) throw new Forbidden("Not found.");
  const next = newSecret();
  const { data, error } = await db().rpc("showcase_visit_switch", { p_session_hash: hashOf(secret), p_new_hash: hashOf(next), p_to: personId, p_hours: SESSION_HOURS });
  const row = (data as { person_id: string; workspace_id: string; expires_at: string }[] | null)?.[0];
  if (error || !row) throw new Forbidden("Not found.");
  const visit = await showcaseVisitOf(next);
  if (!visit) throw new Forbidden("Not found.");
  return { secret: next, personId: row.person_id, workspaceId: row.workspace_id, showcase: visit.showcase, expiresAt: row.expires_at };
}

/** How a Showcase's banner reads (spec 0101 decision 36): who prepared it and where "Talk to us" goes. Names and one address only. */
export type ShowcaseLine = { partner: string | null; talkTo: string };
/** Where "Talk to us" goes when the Partner has set no address. */
export const DEFAULT_TALK_URL = "https://ziffr.net/contact";

/** The banner's words for a Showcase: its Partner's name and address (the default address when none is set). A Showcase made by
 * the command line has no Partner, so no "Prepared by". Any failure to ask gives the plain default. */
export async function showcaseLine(showcase: string): Promise<ShowcaseLine> {
  try {
    const { data } = await db().from("showcases").select("showcase_partners(name, talk_url)").eq("showcase_id", showcase).maybeSingle();
    const p = (data as unknown as { showcase_partners?: { name?: string; talk_url?: string | null } | null } | null)?.showcase_partners;
    const url = typeof p?.talk_url === "string" && /^https:\/\/[^\s<>"]{4,200}$/.test(p.talk_url) ? p.talk_url : DEFAULT_TALK_URL;
    return { partner: p?.name ? String(p.name) : null, talkTo: url };
  } catch {
    return { partner: null, talkTo: DEFAULT_TALK_URL };
  }
}

/** One visit of the log (spec 0101 decision 38): what is kept and nothing else. No address, no browser string. */
export type ShowcaseVisitRow = { label: string; lookupTag: string | null; openedAt: string; startedAs: string; switchedTo: string[]; areas: Record<string, number>; durationSeconds: number; device: string };

/** The visit log of one Showcase, newest first, at most 200. The caller has decided the actor may read it (showcase-word-api.ts). */
export async function readVisitLog(showcase: string): Promise<ShowcaseVisitRow[]> {
  const { data } = await db().from("showcase_visit_log").select("label, lookup_tag, opened_at, last_seen_at, started_as, switched_to, areas, device").eq("showcase_id", showcase).gt("opened_at", new Date(Date.now() - 90 * 86_400_000).toISOString()).order("opened_at", { ascending: false }).limit(200);
  return (data ?? []).map((r) => ({
    label: r.label as string, lookupTag: (r.lookup_tag as string | null) ?? null, openedAt: r.opened_at as string, startedAs: r.started_as as string,
    switchedTo: (r.switched_to as string[] | null) ?? [], areas: (r.areas as Record<string, number> | null) ?? {},
    durationSeconds: Math.max(0, Math.round((new Date(r.last_seen_at as string).getTime() - new Date(r.opened_at as string).getTime()) / 1000)), device: r.device as string,
  }));
}

/** Takes a Showcase's visit rows away (with the Showcase, spec 0101 decision 40). */
export async function deleteVisitLog(showcase: string): Promise<void> {
  const { error } = await db().from("showcase_visit_log").delete().eq("showcase_id", showcase);
  if (error) throw new Error("The visit log could not be deleted.");
}

/** Takes the visit rows older than the 90 days away from every Showcase; the nightly retention job calls it (decision 39). */
export async function purgeVisitLog(): Promise<void> {
  const { error } = await db().rpc("showcase_visit_log_purge", { p_showcase: null });
  if (error) throw new Error("The visit log could not be purged.");
}
