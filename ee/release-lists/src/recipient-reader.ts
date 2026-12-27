// The Recipient reader (spec 0081, ticket #1711; GLOSSARY: Recipient, Release; threat model: outside input, new visibility).
// A Recipient is invited by email address and is nobody of a Workspace: it signs in with a link sent to that address, which
// works once, for 30 minutes, and only in the browser that asked for it (a one-time value kept in that browser's cookie is
// stored beside the link as a hash, so a forwarded email opens nothing), and then holds a session whose cookie value is
// stored as a hash. Its Actor is a RecipientActor, a different type from Actor: no core function written for people takes
// it. It reads only Releases (copies the Owner published) of the lists it is invited to, within the cutoff rules
// (recipient-rules.ts), never a Metric, a Workspace, a draft or another Recipient; it may confirm a Release, once each, and
// can never change anything else. What it may see is worked out from its rows at every request, so a revocation or an erasure
// takes effect at once. Asking for a link answers the same whether or not the address is known.
import { holdsBack } from "@ziffr/core/held-sending";
import { randomUUID } from "node:crypto";
import type { RecipientActor } from "@ziffr/core/actor";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { isAddress, sendMail, type MailTransport } from "@ziffr/core/mail";
import { neverRouted } from "@ziffr/core/practice";
import { openRows } from "@ziffr/core/sealed-columns";
import { claimSignInLink } from "@ziffr/core/sign-in-limits";
import { EXPIRED_KEPT_DAYS, exactAddress, exactHashOf, isSecret, LINK_MINUTES, listAccess, mayRead, newSecret, secretHash, SESSION_DAYS, type ListAccess, type RecipientRowState, type RecipientStatus } from "./recipient-rules";

const UUID = /^[0-9a-f-]{36}$/;
const COLUMNS = "id, workspace_id, list_id, status, activated_at, revoked_at, hidden_at";

type Row = { id: string; workspace_id: string; list_id: string; status: RecipientStatus; activated_at: string | null; revoked_at: string | null; hidden_at: string | null };

const state = (r: Row): RecipientRowState => ({ status: r.status, activatedAt: r.activated_at, revokedAt: r.revoked_at, hiddenAt: r.hidden_at });

/** Makes the pending invitations among these rows active. Only rows `rowsOf` returned: a Workspace that holds what goes out keeps its own pending. */
async function activate(rows: Row[]): Promise<void> {
  const ids = rows.filter((r) => r.status === "pending").map((r) => r.id);
  if (ids.length) await db().from("release_list_recipients").update({ status: "active", activated_at: new Date().toISOString() }).in("id", ids).eq("status", "pending");
}

/** Every row of an exact address (see exactHashOf), in any Workspace, that still means something (an erased one is gone). */
export async function rowsOf(addressHash: string): Promise<Row[]> {
  const { data, error } = await db().from("release_list_recipients").select(COLUMNS).eq("exact_hash", addressHash).in("status", ["pending", "active", "revoked"]);
  if (error) throw new Error("The lists could not be read.");
  // A Workspace that holds what goes out shows its Recipients nothing (spec 0136).
  const rows = (data ?? []) as unknown as Row[];
  const workspaces = [...new Set(rows.map((r) => r.workspace_id))];
  const held = new Set((await Promise.all(workspaces.map(async (w) => ((await holdsBack(w, "release")) ? w : null)))).filter(Boolean));
  return rows.filter((r) => !held.has(r.workspace_id));
}

/** What the address may see of each list it has rows for, by list. */
export function accessByList(rows: Row[]): Map<string, ListAccess> {
  const byList = new Map<string, RecipientRowState[]>();
  for (const r of rows) byList.set(r.list_id, [...(byList.get(r.list_id) ?? []), state(r)]);
  return new Map([...byList].map(([id, s]) => [id, listAccess(s)]));
}

/** What asking for a link answers, whether or not the address is known: the one-time value for this browser's cookie, and
 * only for an address that cannot be a mailbox or has asked too often a note saying so. */
export type LinkAsked = { nonce: string; problem: "invalid" | "limited" | null };

/** Asks for a sign-in link. The answer is the same for an address that is on a list and one that is not, and comes before any
 * work that depends on it: a link is made and sent afterwards (`ctx.defer`, e.g. Next's `after`; without it a task that is not
 * awaited, its errors logged), so the time it takes tells nothing. Counted per address and per network address like every
 * sign-in link (sign-in-limits.ts), which also bounds the mail. A new request makes a new link and leaves the ones still waiting
 * alone, so nobody can lock a Recipient out by asking for it. The link goes only to the address typed, which is the
 * address invited: a Recipient is the exact address. `base` is this site's address, from the request. */
export async function requestRecipientLink(address: unknown, ctx: { network: string | null; base: string; transport?: MailTransport; defer?: (task: () => Promise<void>) => void }): Promise<LinkAsked> {
  const nonce = newSecret();
  const typed = String(address ?? "").trim().toLowerCase();
  if (!isAddress(typed) || neverRouted(typed)) return { nonce, problem: "invalid" };
  const to = exactAddress(typed);
  if (!(await claimSignInLink(to, ctx.network))) return { nonce, problem: "limited" };
  const task = () => makeAndSendLink(to, nonce, ctx).catch((e) => { console.error("Recipient sign-in link failed:", (e as Error)?.message ?? "error"); });
  if (ctx.defer) ctx.defer(task); else void task();
  return { nonce, problem: null };
}

/** The work behind a link request for a known address; nothing for an unknown one. */
async function makeAndSendLink(to: string, nonce: string, ctx: { base: string; transport?: MailTransport }): Promise<void> {
  // Expired links and sessions are not kept: cleaned here, where every new sign-in passes.
  const old = new Date(Date.now() - EXPIRED_KEPT_DAYS * 86_400_000).toISOString();
  await db().from("recipient_sign_ins").delete().lt("expires_at", old);
  await db().from("recipient_sessions").delete().lt("expires_at", old);
  const rows = await rowsOf(exactHashOf(to));
  const access = accessByList(rows);
  const readable = rows.filter((r) => access.get(r.list_id)?.kind !== "none").sort((x, y) => x.id.localeCompare(y.id));
  const anchor = readable[0];
  if (!anchor) return;
  // Links still waiting are NOT ended: each is bound to the browser that asked, so a stranger's link is useless to them, while ending it
  // would let a stranger cancel a real Recipient's link just by asking. How many can wait is bounded by the sign-in limits and the expiry.
  const code = newSecret();
  const { error } = await db().from("recipient_sign_ins").insert({
    id: randomUUID(), workspace_id: anchor.workspace_id, recipient_id: anchor.id, code_hash: secretHash(code), nonce_hash: secretHash(nonce), expires_at: new Date(Date.now() + LINK_MINUTES * 60_000).toISOString(),
  });
  if (error) throw new Error("The link could not be made.");
  // The code sits after the `#`, which a browser never sends, so no request address, Referer or log has it; the page posts it.
  // It goes even to an address under a Mail Block: the person asked for it just now, and nothing on the page would say
  // that it was not sent.
  await sendMail({
    to, subject: "Your Ziffr sign-in link", evenIfBlocked: true,
    text: `Open this link in the same browser you asked from, within ${LINK_MINUTES} minutes. It works once.\n\n${ctx.base}/r/in#${code}\n\nIf you did not ask for it, ignore this message.`,
  }, anchor.workspace_id, ctx.transport);
}

/** Uses a sign-in link: valid once, before it expires, and only with the one-time value of the browser that asked. Returns
 * the session's cookie value, or null for anything wrong, in one answer, so nothing says why. The invitations of the address
 * become active: signing in proved the mailbox. */
export async function redeemRecipientLink(code: unknown, nonce: unknown): Promise<string | null> {
  const r = await redeem(code, nonce);
  return typeof r === "string" ? r : null;
}

/** Like redeemRecipientLink, but says what a failure is, for the page: the session's cookie value, or "used", "expired" or
 * "gone". "Used" is said only when the link was already used before; a link this very call consumed and then refused (access
 * ended, the session could not be stored) is "gone", the true thing. Like whyLinkFailed, only a holder of both the code and
 * the asking browser's value learns more than "gone". */
export async function signInWithRecipientLink(code: unknown, nonce: unknown): Promise<{ session: string } | { failed: "used" | "expired" | "gone" }> {
  const r = await redeem(code, nonce);
  if (r === "refused") return { failed: "gone" };
  if (typeof r === "string") return { session: r };
  return { failed: await whyLinkFailed(code, nonce) };
}

/** The session, "refused" when this call used the link up and then refused to sign in, null when the link was not usable. */
async function redeem(code: unknown, nonce: unknown): Promise<string | "refused" | null> {
  if (!isSecret(code) || !isSecret(nonce)) return null;
  // Used in the same statement that checks it, so two requests cannot both use one link.
  const used = await db().from("recipient_sign_ins").update({ used_at: new Date().toISOString() })
    .eq("code_hash", secretHash(code)).eq("nonce_hash", secretHash(nonce)).is("used_at", null).gt("expires_at", new Date().toISOString()).select("recipient_id, workspace_id");
  if (used.error || !used.data?.length) return null;
  const { recipient_id: anchorId, workspace_id: workspaceId } = used.data[0] as { recipient_id: string; workspace_id: string };
  const anchor = await db().from("release_list_recipients").select("id, exact_hash").eq("id", anchorId).maybeSingle();
  if (anchor.error || !anchor.data) return "refused";
  const hash = anchor.data.exact_hash as string;
  // An address whose access ended with nothing left to see signs in to nothing.
  const rows = await rowsOf(hash);
  if (![...accessByList(rows).values()].some((a) => a.kind !== "none")) return "refused";
  await activate(rows);
  const session = newSecret();
  const { error } = await db().from("recipient_sessions").insert({ token_hash: secretHash(session), workspace_id: workspaceId, recipient_id: anchorId, expires_at: new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString() });
  if (error) return "refused";
  return session;
}

/** Why a link that did not sign in did not: "used", "expired" or "gone". Only a caller that holds both the link's code and the
 * asking browser's value learns more than "gone", so it tells nobody whether an address is known. */
export async function whyLinkFailed(code: unknown, nonce: unknown): Promise<"used" | "expired" | "gone"> {
  if (!isSecret(code) || !isSecret(nonce)) return "gone";
  const found = await db().from("recipient_sign_ins").select("used_at, expires_at").eq("code_hash", secretHash(code)).eq("nonce_hash", secretHash(nonce)).maybeSingle();
  if (found.error || !found.data) return "gone";
  if (found.data.used_at) return "used";
  return new Date(found.data.expires_at as string).getTime() <= Date.now() ? "expired" : "gone";
}

/** The Recipient a session cookie's value belongs to, or null (also for one that ended, expired or whose address was erased). */
export async function recipientFromSession(session: unknown): Promise<RecipientActor | null> {
  if (!isSecret(session)) return null;
  const found = await db().from("recipient_sessions").select("recipient_id").eq("token_hash", secretHash(session)).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (found.error || !found.data) return null;
  const anchor = await db().from("release_list_recipients").select("id, exact_hash").eq("id", found.data.recipient_id as string).maybeSingle();
  if (anchor.error || !anchor.data) return null;
  return { recipient: true, addressHash: anchor.data.exact_hash as string, anchorId: anchor.data.id as string };
}

/** Ends a session (signing out). Whatever the value is, nothing is said about it. */
export async function endRecipientSession(session: unknown): Promise<void> {
  if (!isSecret(session)) return;
  await db().from("recipient_sessions").delete().eq("token_hash", secretHash(session));
}

/** One Release as a Recipient sees it: what the Owner published, nothing of the Metric. */
export type RecipientRelease = { id: string; version: number; metricName: string; unit: string; format: string; decimals: number; periodStart: string; value: number; reason: string; publishedAt: string; confirmedAt: string | null };

/** One number of a list: its current Release (null when the latest was withdrawn), earlier ones, and whether it may be confirmed. */
export type RecipientNumber = { name: string; current: RecipientRelease | null; latestWithdrawn: boolean; earlier: RecipientRelease[]; canConfirm: boolean };

/** One list a Recipient may read. `from` is the Owner's verified domain. `frozenAt` is set when access ended and this is the view up to then. */
export type RecipientList = { id: string; name: string; from: string | null; ended: boolean; frozenAt: string | null; numbers: RecipientNumber[] };

const EARLIER_MAX = 20;

/** Everything a Recipient may read, by list, in the order the lists were first offered. Only Releases inside the access, only the
 * published words and values: no Metric id, no other Recipient, no Owner, no draft. A pending invitation of an address that
 * has signed in is activated here, so that a later revocation freezes what it saw. */
export async function recipientLists(actor: RecipientActor): Promise<RecipientList[]> {
  if (actor?.recipient !== true || typeof actor.addressHash !== "string") throw new Forbidden();
  const rows = await rowsOf(actor.addressHash);
  await activate(rows);
  const access = accessByList(rows);
  const readable = [...access].filter(([, a]) => a.kind !== "none");
  if (readable.length === 0) return [];
  const listIds = readable.map(([id]) => id);
  const rowIds = rows.map((r) => r.id);
  const [lists, items, confirmed] = await Promise.all([
    db().from("release_lists").select("id, workspace_id, owner_id, name, created_at, ended_at").in("id", listIds).order("created_at").order("id"),
    db().from("release_list_items").select("list_id, metric_id, position").in("list_id", listIds),
    db().from("release_confirmations").select("release_id, confirmed_at").in("recipient_id", rowIds),
  ]);
  if (lists.error || items.error || confirmed.error) throw new Error("The lists could not be read.");
  const confirmedAt = new Map((confirmed.data ?? []).map((c) => [c.release_id as string, c.confirmed_at as string]));
  const out: RecipientList[] = [];
  for (const list of (lists.data ?? []) as { id: string; workspace_id: string; owner_id: string | null; ended_at: string | null; name: string }[]) {
    const a = access.get(list.id) as ListAccess;
    const [name] = await openRows("release_lists", list.workspace_id, [list as unknown as Record<string, unknown>]);
    let q = db().from("releases").select("id, metric_id, version, metric_name, unit, format, decimals, period_start, value, value_sealed, reason, published_at, withdrawn_at").eq("list_id", list.id).order("version", { ascending: false });
    if (a.kind === "until") q = q.lte("published_at", a.at);
    const releases = await q;
    if (releases.error) throw new Error("The Releases could not be read.");
    const opened = await openRows("releases", list.workspace_id, (releases.data ?? []) as Record<string, unknown>[]);
    // SECURITY (AGENTS.md rule 3): the cutoff is applied in the query and again here, so a change to one cannot widen the view.
    const seen = opened.filter((r) => mayRead(a, r.published_at as string));
    const position = new Map((items.data ?? []).filter((i) => i.list_id === list.id).map((i) => [i.metric_id as number, i.position as number]));
    const groups = new Map<string, Record<string, unknown>[]>();
    for (const r of seen) {
      const key = r.metric_id === null || r.metric_id === undefined ? `gone:${String(r.metric_name)}` : `m:${r.metric_id}`;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    const view = (r: Record<string, unknown>): RecipientRelease => ({
      id: r.id as string, version: r.version as number, metricName: typeof r.metric_name === "string" ? r.metric_name : "", unit: r.unit as string, format: r.format as string, decimals: r.decimals as number,
      periodStart: r.period_start as string, value: Number(r.value), reason: typeof r.reason === "string" ? r.reason : "", publishedAt: r.published_at as string, confirmedAt: confirmedAt.get(r.id as string) ?? null,
    });
    const numbers = [...groups].map(([key, group]) => {
      const live = group.filter((r) => !r.withdrawn_at).sort((x, y) => (y.version as number) - (x.version as number));
      const latest = [...group].sort((x, y) => (y.version as number) - (x.version as number))[0];
      const current = live[0] ? view(live[0]) : null;
      const metricId = key.startsWith("m:") ? Number(key.slice(2)) : null;
      return { order: metricId === null ? Number.MAX_SAFE_INTEGER : position.get(metricId) ?? Number.MAX_SAFE_INTEGER, number: {
        name: typeof latest.metric_name === "string" ? latest.metric_name : "", current, latestWithdrawn: Boolean(latest.withdrawn_at), earlier: live.slice(1, 1 + EARLIER_MAX).map(view),
        canConfirm: a.kind === "all" && current !== null && !latest.withdrawn_at && current.confirmedAt === null,
      } as RecipientNumber };
    }).sort((x, y) => x.order - y.order).map((n) => n.number);
    out.push({ id: list.id, name: typeof name?.name === "string" ? name.name : "", from: list.owner_id ? await publisherOf(list.owner_id, list.workspace_id) : null, ended: list.ended_at !== null, frozenAt: a.kind === "until" ? a.at : null, numbers });
  }
  return out;
}

/** The Owner's verified domain, which a Recipient is told, or null. Only the domain: nothing else of the claim. */
async function publisherOf(ownerId: string, workspaceId: string): Promise<string | null> {
  const { data, error } = await db().from("publisher_domains").select("id, domain").eq("workspace_id", workspaceId).eq("owner_id", ownerId).not("verified_at", "is", null).is("removed_at", null).maybeSingle();
  if (error || !data) return null;
  const [opened] = await openRows("publisher_domains", workspaceId, [data as Record<string, unknown>]);
  return typeof opened?.domain === "string" ? opened.domain : null;
}

/** Confirms one Release: "I have taken note of this number". Only a current Release of a list the Recipient is invited to now
 * (not one whose access ended: that view is read only); once each, so pressing again changes nothing and the first time stays.
 * The answer is the same for a Release that does not exist and one that is not theirs. */
export async function confirmRelease(actor: RecipientActor, releaseId: unknown): Promise<{ confirmedAt: string }> {
  if (actor?.recipient !== true || typeof actor.addressHash !== "string" || typeof releaseId !== "string" || !UUID.test(releaseId)) throw new Forbidden();
  const found = await db().from("releases").select("id, workspace_id, list_id, metric_id, version, withdrawn_at").eq("id", releaseId).maybeSingle();
  if (found.error) throw new Error("The Release could not be read.");
  const release = found.data;
  if (!release) throw new Forbidden();
  const rows = (await rowsOf(actor.addressHash)).filter((r) => r.list_id === release.list_id);
  const live = rows.find((r) => r.status === "pending" || r.status === "active");
  if (!live) throw new Forbidden();
  if (release.withdrawn_at) throw new Refused("This number was withdrawn.");
  // A Release whose Metric was deleted has no "newest" to compare with: it cannot be confirmed.
  if (release.metric_id === null) throw new Refused("This number is no longer kept up to date, so it cannot be confirmed.");
  {
    const newer = await db().from("releases").select("id", { count: "exact", head: true }).eq("list_id", release.list_id).eq("metric_id", release.metric_id).gt("version", release.version).is("withdrawn_at", null);
    if (newer.error) throw new Error("The Release could not be read.");
    if ((newer.count ?? 0) > 0) throw new Refused("There is a newer number. Confirm that one.");
  }
  const made = await db().from("release_confirmations").upsert({ workspace_id: release.workspace_id, release_id: releaseId, recipient_id: live.id }, { onConflict: "release_id,recipient_id", ignoreDuplicates: true });
  if (made.error) throw new Error("The confirmation could not be saved.");
  const done = await db().from("release_confirmations").select("confirmed_at").eq("release_id", releaseId).eq("recipient_id", live.id).maybeSingle();
  if (done.error || !done.data) throw new Error("The confirmation could not be saved.");
  return { confirmedAt: done.data.confirmed_at as string };
}
