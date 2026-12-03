// Action links (spec 0085, ticket #1845; GLOSSARY: Action link): a link in a message that lets one person answer one
// Question, or approve or send back one Approval, without signing in. It is a bearer credential: whoever holds it acts
// as that person, for that one thing. So nothing is trusted from the link row alone. Every open and every act goes
// through `linkContext`, which checks the row (hash, not used, not revoked, not expired) and the live state: the
// Workspace is live, the person still belongs to it and is no Guest, may see the Metric, still holds this open Action,
// and, for an Approval, the value still waits at the step the link was made for and is not flagged as an Unusual Value.
// Only then are the existing operations called (postReply, approve, sendBack) with the person as the acting one. Only
// the code's SHA-256 is stored, and the code is never logged or audited.
import { createHash, randomBytes } from "node:crypto";
import { Forbidden, type Actor, type WorkspaceRoleName } from "./actor";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { deliverNotice } from "./deliveries";
import { openNames, openOne, openRows } from "./sealed-columns";
import { canSee } from "./sharing";
import { DEMO_WORKSPACE_ID } from "./team";
import { isPracticeWorkspace } from "./practice";
import { personBlocked } from "./user-block";
import { postReply } from "./threads";
import { approve, getState, sendBack } from "./workflow-engine";
import type { ChangeSource } from "./webhook-events";

/** How long a link works, at most: Approval links 3 days, Question links 7 (spec 0085). */
const ACTION_LINK_DAYS = { approval: 3, question: 7 } as const;
/** Days a link outlives its Action's Due Date, when that comes first. */
const GRACE_DAYS = 3;
/** The limits: opens and acts per network address a minute, acts per link in all (spec 0085). */
const ACTION_LINK_LIMITS = { opensPerAddress: 20, actsPerAddress: 5, actsPerLink: 10, perMinuteWithoutAddress: 200 } as const;
/** The longest answer to a Question and the longest comment sent back with a value. */
const ACTION_LINK_ANSWER_MAX = 5000;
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
  const { data: l } = await db().from("action_links").select("id, workspace_id, person_id, action_id, purpose, step, expires_at, opened_at, used_at, revoked_at").eq("code_hash", sha(code)).maybeSingle();
  if (!l || l.used_at || l.revoked_at || new Date(String(l.expires_at)) <= now) return null;
  const ws = String(l.workspace_id);
  const person = String(l.person_id);
  const [{ data: w }, { data: member }] = await Promise.all([
    db().from("workspaces").select("trial_ends_at, trial_closed_at, closed_because").eq("id", ws).maybeSingle(),
    db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", person).maybeSingle(),
  ]);
  if (!w || w.trial_closed_at || w.closed_because || (w.trial_ends_at && new Date(String(w.trial_ends_at)) <= now)) return null;
  if (!(await actionLinksAllowed(ws)) || (await isPracticeWorkspace(ws))) return null;
  // A Guest signs in; a Blocked User does nothing.
  if (!member || member.role === "guest" || (await personBlocked(person).catch(() => true))) return null;
  const { data: sealed } = await db().from("actions").select("id, workspace_id, metric_id, period_start, asker_id, assignee_id, question, kind, purpose, status").eq("id", l.action_id).eq("workspace_id", ws).maybeSingle();
  if (!sealed || sealed.status !== "open" || sealed.assignee_id !== person || sealed.metric_id === null) return null;
  const purpose = l.purpose === "approval" ? "approval" : "question";
  if (purpose === "approval" ? sealed.purpose !== "approval" : sealed.kind !== "question" || sealed.purpose !== null) return null;
  const actor: Actor = { personId: person, workspaceId: ws, role: member.role as WorkspaceRoleName };
  if (!(await canSee(actor, "metric", Number(sealed.metric_id)))) return null;
  if (purpose === "approval") {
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

/** The counter of a network address (hashed: the address itself is never stored). Without a trusted address everybody
 * shares one counter with a larger limit, so a flood is slowed but a real person is not locked out by one other. */
function addressKey(kind: "open" | "act", address: string | null): { key: string; limit: number } {
  const own = kind === "open" ? ACTION_LINK_LIMITS.opensPerAddress : ACTION_LINK_LIMITS.actsPerAddress;
  return address ? { key: `${kind}:${sha(address).slice(0, 40)}`, limit: own } : { key: `${kind}:none`, limit: ACTION_LINK_LIMITS.perMinuteWithoutAddress };
}

/** Makes a link for the person an open Question or Approval waits for, or null when it may have none (the Action is not
 * open or not theirs, a Guest, an Approval flagged as an Unusual Value, a Workspace that may not have links). It
 * returns the code, to be put in the message: it cannot be read back. A reminder makes a new one; older ones work until
 * their own end. */
export async function makeActionLink(workspaceId: string, actionId: number, madeBy: string | null, now = new Date()): Promise<{ code: string; expiresAt: string } | null> {
  if (!(await actionLinksAllowed(workspaceId)) || (await isPracticeWorkspace(workspaceId))) return null;
  const { data: a } = await db().from("actions").select("id, assignee_id, kind, purpose, status, due_date, metric_id, period_start").eq("id", Number(actionId)).eq("workspace_id", workspaceId).maybeSingle();
  if (!a || a.status !== "open" || a.metric_id === null || (a.purpose === "approval" ? false : a.kind !== "question" || a.purpose !== null)) return null;
  const purpose = a.purpose === "approval" ? "approval" : "question";
  let step: number | null = null;
  if (purpose === "approval") {
    const state = await getState(Number(a.metric_id), String(a.period_start));
    if (state?.state !== "approval" || state.approval_action_id !== Number(a.id) || (state.note ?? "").trim() !== "") return null;
    step = state.approval_step;
  }
  const [{ data: w }, { data: member }] = await Promise.all([
    db().from("workspaces").select("trial_ends_at, trial_closed_at, closed_because").eq("id", workspaceId).maybeSingle(),
    db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", a.assignee_id).maybeSingle(),
  ]);
  if (!w || w.trial_closed_at || w.closed_because || !member || member.role === "guest" || (await personBlocked(String(a.assignee_id)).catch(() => true))) return null;
  // The shortest of: the kind's days, the Due Date and three days, the end of a trial.
  const ends = [now.getTime() + ACTION_LINK_DAYS[purpose] * 86_400_000];
  if (a.due_date) ends.push(new Date(`${String(a.due_date).slice(0, 10)}T00:00:00Z`).getTime() + (1 + GRACE_DAYS) * 86_400_000);
  if (w.trial_ends_at) ends.push(new Date(String(w.trial_ends_at)).getTime());
  const expiresAt = new Date(Math.min(...ends));
  if (expiresAt <= now) return null;
  const code = randomBytes(32).toString("base64url");
  const { error } = await db().from("action_links").insert({
    workspace_id: workspaceId, person_id: a.assignee_id, action_id: a.id, purpose, step, code_hash: sha(code), code_prefix: sha(code).slice(0, 8),
    expires_at: expiresAt.toISOString(), created_by: madeBy,
  });
  if (error) throw new Error("The link could not be made.");
  // Whose and for what: never the code.
  await recordAudit(workspaceId, madeBy, { kind: "action_link.created", object: { type: "person", id: String(a.assignee_id) }, details: { action_id: Number(a.id), purpose } });
  return { code, expiresAt: expiresAt.toISOString() };
}

/** What opening a link answers: the one item and the one-time token its page posts back, or that the link no longer
 * works (whatever the reason), or that this address has opened too many. */
export type OpenedActionLink = { status: "ok"; view: ActionLinkView; token: string } | { status: "gone" } | { status: "limited" };

/** Opens a link: shows the one item, as the link's person may see it now. Opening is free and repeatable; acting is once. */
export async function openActionLink(code: unknown, address: string | null, now = new Date()): Promise<OpenedActionLink> {
  const gate = addressKey("open", address);
  if (!(await within(gate.key, gate.limit, 60))) return { status: "limited" };
  const ctx = await linkContext(code, now);
  if (!ctx) return { status: "gone" };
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

/** Takes the one act of a link. The checks are those of opening, made again against the live state, then the page's
 * one-time token and the link's single use are taken in one statement; the existing operation runs as the link's
 * person; if it refuses (nobody approves their own value) the link is given back. The person is told their link was
 * used, and the Owners with them. */
export async function actOnActionLink(code: unknown, token: unknown, act: ActionLinkAct, address: string | null, now = new Date()): Promise<ActedActionLink> {
  const gate = addressKey("act", address);
  if (!(await within(gate.key, gate.limit, 60))) return { status: "limited" };
  const ctx = await linkContext(code, now);
  if (!ctx) return { status: "gone" };
  if (!(await within(`link:${ctx.link.id}`, ACTION_LINK_LIMITS.actsPerLink, 7 * 86_400))) return { status: "limited" };
  // What each kind of link may do, and the words, cut to their limits here and not in the page.
  const text = act.kind === "answer" ? String(act.text ?? "").trim().slice(0, ACTION_LINK_ANSWER_MAX) : act.kind === "send_back" ? String(act.comment ?? "").trim().slice(0, ACTION_LINK_COMMENT_MAX) : "";
  if ((act.kind === "answer") !== (ctx.link.purpose === "question")) return { status: "refused", message: "This link does that no more." };
  if ((act.kind === "answer" || act.kind === "send_back") && !text) return { status: "refused", message: act.kind === "answer" ? "Write your answer first." : "Say what to check." };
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
    await db().rpc("release_action_link", { p_id: ctx.link.id });
    // The operations' own words are plain ("Nobody approves their own value."); anything else is not shown.
    return { status: "refused", message: e instanceof Error && /^(Nobody approves|This (approval|value))/.test(e.message) ? e.message : "That could not be saved. Sign in to do it." };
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
      text: `${you ? "Your" : `${ctx.view.person}'s`} link in a message from Ziffr was used to open it and ${did}, on ${ctx.view.metricName}. ${you ? "If this was not you, open Ziffr and say so: your links are ended and the Owners are told." : `If it was not them, they can say so in Ziffr, or you can end their links.`}`,
      link: `/actions/${ctx.link.actionId}`,
    }).catch((e) => console.error("The notice of a used link was not sent:", e instanceof Error ? e.message : e));
  }
}

/** Ends links at once: all of a person's open links (their own call, "This was not me" also telling the Owners) or all
 * of one Action's (its asker, an Owner or an Admin). Returns how many ended. */
export async function revokeActionLinks(actor: Actor, scope: { personId: string } | { actionId: number }, opts: { notMe?: boolean } = {}): Promise<number> {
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
  if (opts.notMe) {
    const { data: owners } = await db().from("memberships").select("user_id").eq("workspace_id", ws).eq("role", "owner");
    for (const o of owners ?? []) await deliverNotice(ws, { recipientId: String(o.user_id), senderId: actor.personId, subject: "A link was used that was not theirs", text: "Someone says a link in a message from Ziffr was used by somebody else. Their links are ended; look at what was answered or approved and reopen it if needed.", link: "/actions" }).catch(() => undefined);
  }
  return n;
}
