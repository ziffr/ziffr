// Action links (spec 0085, ticket #1845; GLOSSARY: Action link): a link in a message that lets one person answer one
// Question, or approve or send back one Approval, without signing in. It is a bearer credential: whoever holds it acts
// as that person, for that one thing. So nothing is trusted from the link row alone. Every open and every act goes
// through `linkContext`, which checks the row (hash, not used, not revoked, not expired) and the live state: the
// Workspace is live, the person still belongs to it and is no Guest, may see the Metric, still holds this open Action,
// and, for an Approval, the value still waits at the step the link was made for and is not flagged as an Unusual Value.
// Only then are the existing operations called (postReply, approve, sendBack) with the person as the acting one. Only
// the code's SHA-256 is stored, and the code is never logged or audited. The link is `/act#<code>`: a browser never sends
// the part after `#`, so the code is in no request address or Referer; the page posts it in a body.
import { createHash, randomBytes } from "node:crypto";
import { Forbidden, type Actor, type WorkspaceRoleName } from "./actor";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { waitingForecast } from "./forecast-values";
import { awayAmong } from "./away-counts";
import { deliverNotice } from "./deliveries";
import { openNames, openOne, openRows } from "./sealed-columns";
import { canSee } from "./sharing";
import { DEMO_WORKSPACE_ID } from "./team";
import { isPracticeWorkspace } from "./practice";
import { personBlockedIn } from "./user-block";
import { postReply } from "./threads";
import { approve, getState, sendBack } from "./workflow-engine";
import { changeActionState } from "./action-state";
import { workspaceToday } from "./workspace-clock";
import type { ChangeSource } from "./webhook-events";

/** How long a link works, at most: Approval links 3 days, Question links 7 (spec 0085). */
const ACTION_LINK_DAYS = { approval: 3, question: 7 } as const;
/** Days a link outlives its Action's Due Date, when that comes first. */
const GRACE_DAYS = 3;
/** The limits: opens and acts per network address a minute, acts per link in all (spec 0085). */
const ACTION_LINK_LIMITS = { opensPerAddress: 20, actsPerAddress: 5, actsPerLink: 10, opensPerLinkWithoutAddress: 20 } as const;
/** The longest answer to a Question. */
const ACTION_LINK_ANSWER_MAX = 5000;
/** The longest comment sent back with a value. */
export const ACTION_LINK_COMMENT_MAX = 1000;

/** A code as the address carries it: 32 random bytes, base64url. */
const CODE = /^[A-Za-z0-9_-]{43}$/;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** Where the "via link" words and Source of a change come from: the page is a web form. */
const VIA_LINK: ChangeSource = { type: "web_form" };

/** Whether this Workspace may have Action links. A Workspace that enforces two-factor sign-in or SAML never does, as a
 * bearer link would go round that factor (ADR 0003, `ee/`). Nothing enforces either yet, so this is the one place the
 * check will go. */
export async function actionLinksAllowed(workspaceId: string): Promise<boolean> {
  return workspaceId !== DEMO_WORKSPACE_ID;
}

/** What the page shows of one item, and nothing more: the words of the Question or the value under Approval, its Metric
 * and who asked (a first name, or "Someone"). */
export type ActionLinkView = { kind: "question" | "approval"; metricName: string; text: string; asker: string; person: string };

/** What a link's check found, for the callers in this file. */
type Context = { link: { id: number; workspaceId: string; personId: string; actionId: number; purpose: "question" | "approval"; openedAt: string | null }; view: ActionLinkView };

/** The live state behind a code, or null for anything that stops it working (unknown, malformed, expired, used, revoked, a
 * person or Workspace that no longer qualifies, an Action closed or answered elsewhere, an Approval decided or moved on,
 * a Metric the person no longer sees). One answer for all of them: the page does not say which. */
async function linkContext(code: unknown, now: Date): Promise<Context | null> {
  if (typeof code !== "string" || !CODE.test(code)) return null;
  const { data: l } = await db().from("action_links").select("id, workspace_id, person_id, action_id, purpose, step, expires_at, opened_at, used_at, revoked_at, created_at").eq("code_hash", sha(code)).maybeSingle();
  if (!l || l.used_at || l.revoked_at || new Date(String(l.expires_at)) <= now) return null;
  const ws = String(l.workspace_id);
  const person = String(l.person_id);
  const [{ data: w }, { data: member }] = await Promise.all([
    db().from("workspaces").select("trial_ends_at, trial_closed_at, closed_because, closed_by_admin_at").eq("id", ws).maybeSingle(),
    db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", person).maybeSingle(),
  ]);
  if (!w || w.trial_closed_at || w.closed_because || w.closed_by_admin_at || (w.trial_ends_at && new Date(String(w.trial_ends_at)) <= now)) return null;
  if (!(await actionLinksAllowed(ws)) || (await isPracticeWorkspace(ws))) return null;
  // A Guest signs in; a Blocked User does nothing.
  if (!member || member.role === "guest" || (await personBlockedIn(person, ws).catch(() => true))) return null;
  // Someone who is Away has a Stand-in taking over (spec 0085, the stricter rule): their links wait for them to be back.
  if (await isAway(person, ws, now)) return null;
  // Nor does a link from before an Away period that has begun come back to life once that period is over.
  if (await awayBeganSince(person, ws, new Date(String(l.created_at)), now)) return null;
  const { data: sealed } = await db().from("actions").select("id, workspace_id, metric_id, period_start, asker_id, assignee_id, question, kind, purpose, status").eq("id", l.action_id).eq("workspace_id", ws).maybeSingle();
  if (!sealed || sealed.status !== "open" || sealed.assignee_id !== person || sealed.metric_id === null) return null;
  const purpose = l.purpose === "approval" ? "approval" : "question";
  if (purpose === "approval" ? sealed.purpose !== "approval" : sealed.kind !== "question" || sealed.purpose !== null) return null;
  const actor: Actor = { personId: person, workspaceId: ws, role: member.role as WorkspaceRoleName };
  if (!(await canSee(actor, "metric", Number(sealed.metric_id)))) return null;
  // A forecast's Approval has no period state behind it (spec 0131): it stands while the forecast still waits at this task.
  const ahead = purpose === "approval" ? await waitingForecast(ws, Number(sealed.id)) : null;
  if (ahead && (l.step !== null || ahead.submitterId === person || ahead.enteredBy === person)) return null;
  if (purpose === "approval" && !ahead) {
    // Still waiting for this approval, at this step, and not flagged as an Unusual Value: those need signing in.
    const state = await getState(Number(sealed.metric_id), String(sealed.period_start));
    if (state?.state !== "approval" || state.approval_action_id !== Number(sealed.id) || state.approval_step !== l.step || (state.note ?? "").trim() !== "") return null;
  }
  const [[a], metric, people] = await Promise.all([
    openRows("actions", ws, [sealed]),
    db().from("metrics").select("id, name, workspace_id, archived_at").eq("id", sealed.metric_id).eq("workspace_id", ws).maybeSingle().then((r) => openOne("metrics", ws, r.data)),
    db().from("profiles").select("id, name").in("id", [sealed.asker_id, person]).then((r) => openNames(ws, r.data)),
  ]);
  if (!a || a.question === null || !metric || metric.archived_at) return null;
  const nameOf = (id: string) => String(people?.find((p) => p.id === id)?.name ?? "Someone");
  const words = String(a.question);
  return {
    link: { id: Number(l.id), workspaceId: ws, personId: person, actionId: Number(sealed.id), purpose, openedAt: (l.opened_at as string | null) ?? null },
    view: {
      kind: purpose, metricName: String(metric.name), person: nameOf(person),
      // The Approval's own words end with how to reply by message, which means nothing on this page.
      text: purpose === "approval" ? words.replace(/\s*Reply [“"]approve[”"][\s\S]*$/, "") : words,
      asker: nameOf(String(sealed.asker_id)).split(/\s+/)[0] || "Someone",
    },
  };
}

/** Counts one hit against a limit, in the database; true while within it. A database that does not answer refuses: the
 * limit must not fall away when it is needed. */
async function within(key: string, limit: number, seconds: number): Promise<boolean> {
  const { data, error } = await db().rpc("action_link_hit", { p_key: key, p_limit: limit, p_seconds: seconds });
  return !error && data === true;
}

/** Whether the person is Away today, by their Workspace's day. */
async function isAway(personId: string, workspaceId: string, now: Date): Promise<boolean> {
  return (await awayAmong(workspaceId, [personId], await workspaceToday(workspaceId, now))).has(personId);
}

/** Whether an Away period of the person began, by the Workspace's day, after the link was made. Whoever set it: Away
 * ends links in every Workspace (spec 0085). */
async function awayBeganSince(personId: string, workspaceId: string, madeAt: Date, now: Date): Promise<boolean> {
  const { data, error } = await db().from("away").select("starts").eq("user_id", personId).lte("starts", await workspaceToday(workspaceId, now));
  // Fail closed.
  if (error) return true;
  const madeOn = await workspaceToday(workspaceId, madeAt);
  return (data ?? []).some((a) => String(a.starts) > madeOn);
}

/** The counter of a network address (hashed: the address itself is never stored), or null without a trusted address (no
 * `ZIFFR_PROXY_HOPS`). One counter shared by "no address" would let one client lock every link out, so then only the
 * counters of the link itself hold. */
function addressKey(kind: "open" | "act", address: string | null): { key: string; limit: number } | null {
  const own = kind === "open" ? ACTION_LINK_LIMITS.opensPerAddress : ACTION_LINK_LIMITS.actsPerAddress;
  return address ? { key: `${kind}:${sha(address).slice(0, 40)}`, limit: own } : null;
}

/** Makes a link for the person an open Question or Approval waits for, or null when it may have none (the Action is not
 * open or not theirs, a Guest, Blocked or Away, an Approval flagged as an Unusual Value, a Workspace that may not have
 * links, a person who said "This wasn't me" and has not allowed links again). It returns the code, to be put in the
 * message: it cannot be read back. A reminder makes a new one, which ends the person's earlier unused one for the Action. */
export async function makeActionLink(workspaceId: string, actionId: number, madeBy: string | null, now = new Date()): Promise<{ code: string; path: string; expiresAt: string } | null> {
  if (!(await actionLinksAllowed(workspaceId)) || (await isPracticeWorkspace(workspaceId))) return null;
  const { data: a } = await db().from("actions").select("id, assignee_id, kind, purpose, status, due_date, metric_id, period_start").eq("id", Number(actionId)).eq("workspace_id", workspaceId).maybeSingle();
  if (!a || a.status !== "open" || a.metric_id === null || (a.purpose === "approval" ? false : a.kind !== "question" || a.purpose !== null)) return null;
  const purpose = a.purpose === "approval" ? "approval" : "question";
  let step: number | null = null;
  if (purpose === "approval" && !(await waitingForecast(workspaceId, Number(a.id)))) {
    const state = await getState(Number(a.metric_id), String(a.period_start));
    if (state?.state !== "approval" || state.approval_action_id !== Number(a.id) || (state.note ?? "").trim() !== "") return null;
    step = state.approval_step;
  }
  const [{ data: w }, { data: member }] = await Promise.all([
    db().from("workspaces").select("trial_ends_at, trial_closed_at, closed_because, closed_by_admin_at").eq("id", workspaceId).maybeSingle(),
    db().from("memberships").select("role, action_links_off_at").eq("workspace_id", workspaceId).eq("user_id", a.assignee_id).maybeSingle(),
  ]);
  if (!w || w.trial_closed_at || w.closed_because || w.closed_by_admin_at || !member || member.role === "guest" || (await personBlockedIn(String(a.assignee_id), workspaceId).catch(() => true))) return null;
  // Someone who said "This wasn't me" gets no new link until they, or an Owner, allow links again; nor someone who is Away
  // (a Stand-in takes over, and an Away person's links do not work anyway).
  if (member.action_links_off_at) return null;
  if (await isAway(String(a.assignee_id), workspaceId, now)) return null;
  // The shortest of: the kind's days, the Due Date and three days, the end of a trial.
  const ends = [now.getTime() + ACTION_LINK_DAYS[purpose] * 86_400_000];
  if (a.due_date) ends.push(new Date(`${String(a.due_date).slice(0, 10)}T00:00:00Z`).getTime() + (1 + GRACE_DAYS) * 86_400_000);
  if (w.trial_ends_at) ends.push(new Date(String(w.trial_ends_at)).getTime());
  const expiresAt = new Date(Math.min(...ends));
  if (expiresAt <= now) return null;
  const code = randomBytes(32).toString("base64url");
  const { data: made, error } = await db().from("action_links").insert({
    workspace_id: workspaceId, person_id: a.assignee_id, action_id: a.id, purpose, step, code_hash: sha(code), code_prefix: sha(code).slice(0, 8),
    expires_at: expiresAt.toISOString(), created_by: madeBy,
  }).select("id").single();
  // The database refuses a link for a person whose links are off (the flag set between the read above and this insert).
  if (error?.code === "23514") return null;
  if (error || !made) throw new Error("The link could not be made.");
  // One live link per person per Action: the earlier unused ones end now. A used link stays as the record of its use.
  const { data: replaced } = await db().from("action_links").update({ revoked_at: now.toISOString(), revoked_reason: "replaced" })
    .eq("workspace_id", workspaceId).eq("person_id", a.assignee_id).eq("action_id", a.id).is("used_at", null).is("revoked_at", null).neq("id", made.id).select("id");
  if ((replaced ?? []).length > 0) await recordAudit(workspaceId, madeBy, { kind: "action_link.revoked", object: { type: "person", id: String(a.assignee_id) }, details: { count: replaced!.length, reason: "replaced" } });
  // Whose and for what: never the code.
  await recordAudit(workspaceId, madeBy, { kind: "action_link.created", object: { type: "person", id: String(a.assignee_id) }, details: { action_id: Number(a.id), purpose } });
  // The code goes after `#`: a browser never sends that part, so no request address, log or Referer carries it.
  return { code, path: `/act#${code}`, expiresAt: expiresAt.toISOString() };
}

/** What opening a link answers: the one item and the one-time token its page posts back, or that the link no longer
 * works (whatever the reason), or that this address has opened too many. */
export type OpenedActionLink = { status: "ok"; view: ActionLinkView; token: string } | { status: "gone" } | { status: "limited" };

/** Opens a link: shows the one item, as the link's person may see it now. Opening is free and repeatable; acting is once. */
export async function openActionLink(code: unknown, address: string | null, now = new Date()): Promise<OpenedActionLink> {
  const gate = addressKey("open", address);
  if (gate && !(await within(gate.key, gate.limit, 60))) return { status: "limited" };
  const ctx = await linkContext(code, now);
  if (!ctx) return { status: "gone" };
  // Without a trusted address, the link's own counter (pruned after minutes, as the address ones are).
  if (!gate && !(await within(`open:link${ctx.link.id}`, ACTION_LINK_LIMITS.opensPerLinkWithoutAddress, 60))) return { status: "limited" };
  // A new token for each page shown; the latest one is the one that works.
  const token = randomBytes(16).toString("base64url");
  await db().from("action_links").update({ form_nonce_hash: sha(token), ...(ctx.link.openedAt ? {} : { opened_at: now.toISOString() }) }).eq("id", ctx.link.id).is("used_at", null);
  if (!ctx.link.openedAt) await recordAudit(ctx.link.workspaceId, ctx.link.personId, { kind: "action_link.opened", object: { type: "person", id: ctx.link.personId }, details: { action_id: ctx.link.actionId } });
  return { status: "ok", view: ctx.view, token };
}

/** What the person does with the item: answer a Question, or approve or send back an Approval. */
export type ActionLinkAct = { kind: "answer"; text: unknown } | { kind: "approve" } | { kind: "send_back"; comment: unknown };

/** What an act answers: done (the words to show), refused with words to show (the link stays), or gone or limited as on opening. */
export type ActedActionLink = { status: "done"; message: string } | { status: "refused"; message: string } | { status: "gone" } | { status: "limited" };

/** The refusals of `approve` and `sendBack` that change nothing and say so in plain words: only these give a link back. */
const KNOWN_REFUSAL = /^(Nobody approves|This (approval|value|forecast))/;

/** Takes the one act of a link. The checks are those of opening, made again against the live state, then the page's
 * one-time token and the link's single use are taken in one statement; the existing operation runs as the link's
 * person; if it refuses (nobody approves their own value) the link is given back. The person is told their link was
 * used, and the Owners with them. */
export async function actOnActionLink(code: unknown, token: unknown, act: ActionLinkAct, address: string | null, now = new Date()): Promise<ActedActionLink> {
  const gate = addressKey("act", address);
  if (gate && !(await within(gate.key, gate.limit, 60))) return { status: "limited" };
  const ctx = await linkContext(code, now);
  if (!ctx) return { status: "gone" };
  if (!(await within(`link:${ctx.link.id}`, ACTION_LINK_LIMITS.actsPerLink, 7 * 86_400))) return { status: "limited" };
  // Anything but the three acts is refused (never read as an approval); no act at all is a link that does not work.
  if (!act || typeof act !== "object") return { status: "gone" };
  const kind: unknown = (act as { kind?: unknown }).kind;
  if (kind !== "answer" && kind !== "approve" && kind !== "send_back") return { status: "refused", message: "This link does that no more." };
  // What each kind of link may do, and the words: an answer is cut to its limit, a longer comment is refused, here and not in the page.
  const text = act.kind === "answer" ? String(act.text ?? "").trim().slice(0, ACTION_LINK_ANSWER_MAX) : act.kind === "send_back" ? String(act.comment ?? "").trim() : "";
  if ((act.kind === "answer") !== (ctx.link.purpose === "question")) return { status: "refused", message: "This link does that no more." };
  if ((act.kind === "answer" || act.kind === "send_back") && !text) return { status: "refused", message: act.kind === "answer" ? "Write your answer first." : "Say what to check." };
  if (act.kind === "send_back" && text.length > ACTION_LINK_COMMENT_MAX) return { status: "refused", message: `Keep it to ${ACTION_LINK_COMMENT_MAX} characters.` };
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(token)) return { status: "gone" };
  const { data: taken } = await db().rpc("use_action_link", { p_id: ctx.link.id, p_nonce_hash: sha(token) });
  if (taken !== true) return { status: "gone" };
  const { workspaceId: ws, personId, actionId } = ctx.link;
  let message: string;
  try {
    if (act.kind === "answer") { await postReply(ws, actionId, personId, text, null, VIA_LINK, false); message = "Your answer was sent."; }
    else if (act.kind === "approve") { await approve(ws, actionId, personId, VIA_LINK); message = "Approved."; }
    else { await sendBack(ws, actionId, personId, text, VIA_LINK); message = "Sent back."; }
  } catch (e) {
    // Only a refusal we know of gives the link back (nothing was changed). Any other failure may have changed something
    // before it threw, so the link stays used and the person is still told it was used.
    const known = e instanceof Error && KNOWN_REFUSAL.test(e.message);
    if (known) await db().rpc("release_action_link", { p_id: ctx.link.id });
    else await tellLinkWasUsed(ctx, act.kind);
    // The operations' own words are plain ("Nobody approves their own value."); anything else is not shown.
    return { status: "refused", message: known ? (e as Error).message : "That could not be saved. Sign in to do it." };
  }
  await recordAudit(ws, personId, { kind: "action_link.acted", object: { type: "person", id: personId }, details: { action_id: actionId, what: act.kind, via: "link" } });
  await tellLinkWasUsed(ctx, act.kind);
  return { status: "done", message };
}

/** Tells the person that their link was used, and the Owners, so someone who did not do it can say so. Never says who
 * acted: Ziffr cannot know who held the link. The words hold no value and no answer. */
async function tellLinkWasUsed(ctx: Context, what: ActionLinkAct["kind"]): Promise<void> {
  const did = what === "answer" ? "answered a question" : what === "approve" ? "approved a value" : "sent a value back";
  const { data: owners } = await db().from("memberships").select("user_id").eq("workspace_id", ctx.link.workspaceId).eq("role", "owner");
  const told = new Set([ctx.link.personId, ...(owners ?? []).map((o) => String(o.user_id))]);
  for (const id of told) {
    const you = id === ctx.link.personId;
    await deliverNotice(ctx.link.workspaceId, {
      recipientId: id, senderId: null, quiet: false,
      subject: you ? "Your link was used" : `A link of ${ctx.view.person} was used`,
      text: `${you ? "Your" : `${ctx.view.person}'s`} link in a message from Ziffr was used to open it and ${did}, on ${ctx.view.metricName}. ${you ? "If this was not you, open this item in Ziffr and press “This wasn’t me”: your links are ended and the Owners are told." : `If it was not them, they can say so in Ziffr, or you can end their links and, for a Question, reopen it.`}`,
      link: `/actions/${ctx.link.actionId}`,
    }).catch((e) => console.error("The notice of a used link was not sent:", e instanceof Error ? e.message : e));
  }
}

/** Ends links at once: all of a person's open links (their own call, "This was not me" also telling the Owners) or all
 * of one Action's (its asker, an Owner or an Admin). Returns how many ended. */
export async function revokeActionLinks(actor: Actor, scope: { personId: string } | { actionId: number }, opts: { notMe?: boolean; about?: number } = {}): Promise<number> {
  if (actor.key) throw new Forbidden();
  const ws = actor.workspaceId;
  let query = db().from("action_links").update({ revoked_at: new Date().toISOString(), revoked_reason: "revoked by hand" }).eq("workspace_id", ws).is("revoked_at", null).is("used_at", null);
  if ("personId" in scope) {
    // Their own, or an Owner's or Admin's for them.
    if (scope.personId !== actor.personId && actor.role !== "owner" && actor.role !== "admin") throw new Forbidden();
    query = query.eq("person_id", scope.personId);
  } else {
    const { data: a } = await db().from("actions").select("asker_id").eq("id", Number(scope.actionId)).eq("workspace_id", ws).maybeSingle();
    if (!a || (a.asker_id !== actor.personId && actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden();
    query = query.eq("action_id", Number(scope.actionId));
  }
  const { data } = await query.select("id");
  const n = data?.length ?? 0;
  await recordAudit(ws, actor.personId, { kind: "action_link.revoked", object: { type: "person", id: "personId" in scope ? scope.personId : actor.personId }, details: { count: n, reason: opts.notMe ? "not me" : "by hand" } });
  // Only when something ended: a press that changed nothing tells nobody.
  if (opts.notMe && n > 0) {
    const { data: owners } = await db().from("memberships").select("user_id").eq("workspace_id", ws).eq("role", "owner");
    for (const o of owners ?? []) await deliverNotice(ws, { recipientId: String(o.user_id), senderId: actor.personId, subject: "A link was used that was not theirs", text: "Someone says a link in a message from Ziffr was used by somebody else. Their links are ended; look at what was answered or approved and, for a Question, reopen it if needed.", link: opts.about ? `/actions/${Number(opts.about)}` : "/actions" }).catch(() => undefined);
  }
  return n;
}

/** Ends a person's open links for an Away period, in every Workspace where its first day has come (the stricter rule of
 * spec 0085): a period still ahead ends nothing yet. `madeBeforeOnly` is for a period about to be replaced or cleared,
 * and spares the links made since it began, so that changing the dates revives no link that the period had ended. */
export async function endLinksForAway(personId: string, starts: string, madeBeforeOnly = false, now = new Date()): Promise<void> {
  const { data, error } = await db().from("action_links").select("id, workspace_id, created_at").eq("person_id", personId).is("revoked_at", null).is("used_at", null);
  if (error) throw new Error("Open links could not be ended.");
  const ids: number[] = [];
  for (const l of data ?? []) {
    const ws = String(l.workspace_id);
    if (starts > (await workspaceToday(ws, now))) continue;
    if (!madeBeforeOnly || (await workspaceToday(ws, new Date(String(l.created_at)))) < starts) ids.push(Number(l.id));
  }
  if (!ids.length) return;
  const { error: unsaved } = await db().from("action_links").update({ revoked_at: now.toISOString(), revoked_reason: "away" }).in("id", ids).is("used_at", null);
  if (unsaved) throw new Error("Open links could not be ended.");
}

/** Ends every open link of a person, at once and with no Actor: a Stand-in taking over, a block or "This wasn't me" (spec
 * 0085). In one Workspace, or in all of them. */
export async function endLinksOf(personId: string, reason: "stand-in" | "not me" | "blocked", workspaceId?: string): Promise<void> {
  let q = db().from("action_links").update({ revoked_at: new Date().toISOString(), revoked_reason: reason }).eq("person_id", personId).is("revoked_at", null).is("used_at", null);
  if (workspaceId) q = q.eq("workspace_id", workspaceId);
  const { error } = await q;
  // Fail closed: the callers write "ended" lines, so a failed update must not pass for done.
  if (error) throw new Error("Open links could not be ended.");
}

/** What the signed-in person may do about a link used on one Action: say it was not them (their own link was used), and,
 * for an Owner, reopen a Question that was answered through a link. */
export async function linkUseOn(actor: Actor, actionId: number): Promise<{ mine: boolean; canReopen: boolean; off: boolean }> {
  if (actor.key) return { mine: false, canReopen: false, off: false };
  const used = await usedLinks(actor.workspaceId, actionId);
  if (used.length === 0) return { mine: false, canReopen: false, off: false };
  const { data: m } = await db().from("memberships").select("action_links_off_at").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle();
  const { data: a } = await db().from("actions").select("status, kind, purpose").eq("id", Number(actionId)).eq("workspace_id", actor.workspaceId).maybeSingle();
  return { mine: used.some((p) => p === actor.personId), off: !!m?.action_links_off_at, canReopen: actor.role === "owner" && a?.status === "answered" && a.kind === "question" && a.purpose === null };
}

/** The people whose links were used on an Action. */
async function usedLinks(workspaceId: string, actionId: number): Promise<string[]> {
  const { data } = await db().from("action_links").select("person_id").eq("workspace_id", workspaceId).eq("action_id", Number(actionId)).not("used_at", "is", null);
  return (data ?? []).map((l) => String(l.person_id));
}

/** "This wasn't me": the person whose link was used on this Action says so. Signed in only. Their open links end and the
 * Owners are told, with where to look; the Owner can then reopen a Question (`reopenAfterLink`). */
export async function reportLinkNotMe(actor: Actor, actionId: number): Promise<number> {
  if (actor.key || !(await usedLinks(actor.workspaceId, actionId)).includes(actor.personId)) throw new Forbidden();
  // From now on no new link is made for them here, until they or an Owner allow links again.
  // It fails closed: if the flag cannot be set, nothing is ended and the person is told, so they can press again.
  const { error } = await db().from("memberships").update({ action_links_off_at: new Date().toISOString() }).eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId);
  if (error) throw new Error("Your links could not be switched off. Nothing was changed; please try again.");
  const ended = await revokeActionLinks(actor, { personId: actor.personId }, { notMe: true, about: Number(actionId) });
  // Belt and braces: a link made while the flag was being set ends too (the database refuses new ones now).
  await endLinksOf(actor.personId, "not me", actor.workspaceId);
  return ended;
}

/** Allows Action links for a person again after "This wasn't me": the person themself, or an Owner. Returns whether the
 * flag was set. */
export async function allowActionLinksAgain(actor: Actor, personId: string): Promise<boolean> {
  if (actor.key || (personId !== actor.personId && actor.role !== "owner")) throw new Forbidden();
  const { data } = await db().from("memberships").update({ action_links_off_at: null }).eq("workspace_id", actor.workspaceId).eq("user_id", personId).not("action_links_off_at", "is", null).select("user_id");
  const was = (data ?? []).length > 0;
  if (was) await recordAudit(actor.workspaceId, actor.personId, { kind: "action_link.allowed", object: { type: "person", id: personId }, details: {} });
  return was;
}

/** The people in the Workspace whose Action links are off after "This wasn't me": an Owner's list, so the Owner can
 * allow them again. Only ids of people the Owner already sees on the Members page, no times and no reasons. */
export async function peopleWithActionLinksOff(actor: Actor): Promise<string[]> {
  if (actor.key || actor.role !== "owner") throw new Forbidden();
  const { data } = await db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId).not("action_links_off_at", "is", null);
  return (data ?? []).map((m) => String(m.user_id));
}

/** An Owner reopens a Question that was answered through a link, so the right person can answer it. Not an Approval:
 * a decided value is looked at and corrected in Ziffr. */
export async function reopenAfterLink(actor: Actor, actionId: number): Promise<void> {
  if (actor.key || actor.role !== "owner" || (await usedLinks(actor.workspaceId, actionId)).length === 0) throw new Forbidden();
  const r = await changeActionState(actor.workspaceId, Number(actionId), { to: "open", from: ["answered"], guard: { kind: "question", purpose: "plain" } });
  if (!r.changed) throw new Error("This Question cannot be reopened here.");
  await recordAudit(actor.workspaceId, actor.personId, { kind: "action_link.reopened", object: { type: "person", id: actor.personId }, details: { action_id: Number(actionId) } });
}
