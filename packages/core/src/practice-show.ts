// "Show me" in a Practice Workspace (spec 0063; GLOSSARY: Practice Workspace, Made-up Person): one press makes a made-up
// person do something TO the person the Workspace was made for, so they see it arrive on their own chosen channel: a
// Task, a Question, a value to approve, a notice that someone submitted a value, an Alert. Owner decision 2026-12-21.
// SECURITY: the only input is the kind, from a closed set. No parameter names a recipient, a Metric, a person or any
// words: the recipient is always the acting person, who must be the one the Workspace was made for (never a key, never the
// demo); the doer is a made-up person of this Workspace who already holds a Token on a Metric the person sees. The send
// path asks practice.ts for every message, so nothing leaves but to the person's own verified address or chat account.
// Limited like every message to oneself (internal/self-send.ts); a press that finds nothing to show uses none of it.
import type { Actor } from "./actor";
import { visibleMetricIds, allSeriesFor } from "./access";
import { audit } from "./audit-log";
import { db } from "./db";
import { membershipOf } from "./workspace-row";
import { openWorkflowRows } from "./workflow-rows";
import { openRows } from "./sealed-columns";
import { refuseInDemo } from "./demo";
import { deliverNotice } from "./deliveries";
import { yearStartFor } from "./fiscal-year";
import { isInstallationAdmin } from "./installation-admins";
import { claimSelfSend } from "./internal/self-send";
import { periodStart } from "./periods";
import { PracticeRefused, practiceFor } from "./practice";
import { ADMIN_ONLY, sampleWay, sendPracticeSample, type ChatWay, type SampleResult } from "./practice-samples";
import { ask } from "./questions";
import { submitValue } from "./submissions";
import { withApprovalWay } from "./approval-way";
import { limitWords } from "./test-message-words";
import type { Period, WorkflowConfig } from "./types";
import { workspaceToday } from "./workspace-clock";

/** What a made-up person can do to the person: a closed set, checked against what the browser sends. */
export const SHOW_KINDS = ["task", "question", "approval", "submitted", "alert"] as const;
/** One of the things to be shown. */
export type ShowKind = (typeof SHOW_KINDS)[number];

/** What became of a press, in Ziffr's words: `by` is the made-up person who did it, `what` a short line about it. */
export type ShowResult = SampleResult & { by: string | null; what: string };

const NOTHING = "Nothing here has a made-up person on it that you can see, so there is nothing to show.";
const FAILED = "That could not be shown. Try again in a moment.";
const QUESTIONS = ["Is there anything behind this figure that we should know?", "Can you tell me what moved this number?", "Do you want me to change anything before we close the period?"];
const TASKS = ["Please add a short note to this number before we meet.", "Please check this number against the source and tell me when it is done.", "Please look at this period and say if anything is missing."];

type Candidate = { metricId: number; slug: string; name: string; period: Period; submitterId: string; code: string; workflowId: number | null; webForm: boolean };

/** Metrics the person sees, held by a made-up person of this Workspace: whom the person can be shown something by. */
async function candidates(actor: Actor): Promise<Candidate[]> {
  const ws = actor.workspaceId;
  const { data: tokens } = await db().from("tokens").select("code, metric_id, submitter_id").eq("workspace_id", ws).neq("submitter_id", actor.personId).is("stands_in_for", null).limit(500);
  const ids = [...new Set((tokens ?? []).map((t) => t.metric_id as number))];
  if (!ids.length) return [];
  // A Metric's name is sealed in a Workspace: it is opened before it is shown.
  const metrics = await openRows("metrics", ws, (await db().from("metrics").select("id, slug, name, period, workflow_id, sources").eq("workspace_id", ws).in("id", ids).eq("kind", "number").is("formula", null).is("archived_at", null).order("id").limit(200)).data);
  const seen = await visibleMetricIds(ws, actor.personId, (await allSeriesFor(actor, { points: 1 })).metrics);
  const byId = new Map((metrics ?? []).map((m) => [m.id as number, m]));
  // Who was made up in this Workspace: one read for all the Token holders.
  const { data: made } = await db().from("profiles").select("id").eq("made_up_in", ws).in("id", [...new Set((tokens ?? []).map((t) => t.submitter_id as string))]);
  const madeUp = new Set((made ?? []).map((r) => r.id as string));
  const found: Candidate[] = [];
  for (const t of tokens ?? []) {
    const m = byId.get(t.metric_id as number);
    if (!m || !seen.has(m.id as number) || !madeUp.has(t.submitter_id as string)) continue;
    found.push({ metricId: m.id as number, slug: m.slug as string, name: m.name as string, period: m.period as Period, submitterId: t.submitter_id as string, code: t.code as string, workflowId: (m.workflow_id as number | null) ?? null, webForm: ((m.sources as string[] | null) ?? []).includes("web_form") });
  }
  return found;
}

/** A person's Actor in a Workspace, with the role their membership has: the way every Actor is made (null for a non-member). */
async function actorIn(workspaceId: string, personId: string): Promise<Actor | null> {
  const m = await membershipOf(workspaceId, personId);
  return m ? { personId, workspaceId, role: m.role as Actor["role"] } : null;
}

function refuseNoActor(): never {
  throw new PracticeRefused(NOTHING);
}

async function nameOf(personId: string): Promise<string> {
  const { data } = await db().from("profiles").select("name").eq("id", personId).maybeSingle();
  return (data?.name as string | undefined) ?? "A made-up person";
}

/** Workflows with an approval step that has the person as Approver. */
async function approvedByPerson(actor: Actor): Promise<Map<number, boolean>> {
  // The configuration is sealed in a Workspace: it is opened before it is read.
  const { data } = await db().from("workflows").select("id, config").eq("workspace_id", actor.workspaceId);
  const ids = new Map<number, boolean>();
  for (const w of await openWorkflowRows(actor.workspaceId, data)) {
    const config = w.config as WorkflowConfig | null;
    const step = config?.steps?.find((s) => s.type === "approve" && s.approvers.includes(actor.personId));
    // true: the Workflow has every value approved; otherwise only an unusual one waits, so the value sent is far off.
    if (step && step.type === "approve") ids.set(w.id as number, step.values === "every");
  }
  return ids;
}

/** The thing to do once the press has a place under the limit: who did it and a line about it, or null if nothing fit. */
type Do = () => Promise<{ by: string; what: string } | null>;

async function find(actor: Actor, kind: Exclude<ShowKind, "alert">, via: ChatWay): Promise<Do> {
  const ws = actor.workspaceId;
  const list = await candidates(actor);
  if (!list.length) throw new PracticeRefused(NOTHING);
  const today = await workspaceToday(ws);
  const start = async (c: Candidate) => periodStart(today, c.period, await yearStartFor(ws, c.period));
  const pick = (words: readonly string[]): string => words[Math.floor(Date.now() / 1000) % words.length]!;
  if (kind === "task" || kind === "question") {
    return async () => {
      const due = new Date(Date.parse(today) + 3 * 86400000).toISOString().slice(0, 10);
      for (const c of list) {
        try {
          await ask((await actorIn(ws, c.submitterId)) ?? refuseNoActor(), { metricId: c.metricId, assigneeId: actor.personId, period: await start(c), text: kind === "task" ? pick(TASKS) : pick(QUESTIONS), kind, via, ...(kind === "task" ? { due } : {}) });
          return { by: await nameOf(c.submitterId), what: kind === "task" ? `A Task about ${c.name}.` : `A Question about ${c.name}.` };
        } catch { /* this Metric does not take one now; try the next */ }
      }
      return null;
    };
  }
  if (kind === "submitted") {
    return async () => {
      const c = list[0]!;
      const by = await nameOf(c.submitterId);
      await deliverNotice(ws, { recipientId: actor.personId, senderId: c.submitterId, subject: `${by} submitted ${c.name}`, text: `${by} submitted a value for ${c.name}.`, link: `/metrics/${c.slug}`, via, shownInPractice: true });
      return { by, what: `A notice that ${c.name} was submitted.` };
    };
  }
  // A value for approval: the made-up Submitter sends it as people do, so the Workflow asks the person to approve it, by the way chosen here, as for a Task and a Question.
  const mine = await approvedByPerson(actor);
  const withApproval = list.filter((c) => c.webForm && c.workflowId !== null && mine.has(c.workflowId));
  if (!withApproval.length) throw new PracticeRefused("None of your Metrics has a made-up person who sends numbers for you to approve.");
  return async () => {
    for (const c of withApproval) {
      const period = await start(c);
      const { data: last } = await db().from("observations").select("value").eq("workspace_id", ws).eq("metric_id", c.metricId).order("period_start", { ascending: false }).limit(1);
      const base = Number(last?.[0]?.value);
      if (!Number.isFinite(base)) continue;
      const value = Math.round(base * (mine.get(c.workflowId!) ? 1.05 : 3) * 100) / 100;
      try {
        const r = await withApprovalWay(via, () => submitValue({ source: "web_form", sender: c.code, text: String(value), formPeriod: period }));
        if (r.ok) return { by: await nameOf(c.submitterId), what: `${c.name} was sent in and waits for your approval.` };
      } catch { /* try the next */ }
    }
    return null;
  };
}

/** Lets a made-up person do one thing to the person of their own Practice Workspace; it arrives on the way they switched
 * on. Refused anywhere else, for an Access Key, with no way switched on, once the person is no Installation Admin, and for
 * a kind that is not one of the five. Over a limit it sends nothing. */
export async function showPracticeMe(actor: Actor, kind: unknown): Promise<ShowResult> {
  refuseInDemo(actor);
  const chosen = SHOW_KINDS.find((k) => k === kind);
  if (!chosen) throw new PracticeRefused("Choose what you want to be shown.");
  if (actor.viaKey || (await practiceFor(actor.workspaceId)) !== actor.personId) throw new PracticeRefused("This is only for your own Practice Workspace.");
  if (chosen === "alert") return { ...(await sendPracticeSample(actor, "alert")), by: null, what: "An Alert on a Metric." };
  const way = await sampleWay(actor);
  if (!(await isInstallationAdmin({ personId: actor.personId }))) throw new PracticeRefused(ADMIN_ONLY);
  // The slot of the limit is taken first, so a press that finds nothing still counts and cannot be used to search for free.
  const claim = await claimSelfSend(actor.workspaceId, actor.personId, way, FAILED);
  if (!claim.ok) return { way, state: "limited", note: limitWords(claim.limit, claim.resetsAt, Date.now(), claim.perDay), by: null, what: "" };
  const act = await find(actor, chosen, way);
  const done = await act();
  if (!done) throw new PracticeRefused(NOTHING);
  await audit(actor, { kind: "practice.shown", details: { way, shown: chosen } });
  return { way, state: "sent", note: null, ...done };
}

/** The same as `showPracticeMe`, for the person's own Practice Workspace when they are in another Workspace (Your settings).
 * It builds the person's own Actor in that Workspace only after reading that the Workspace was made for them and that they
 * are a member; it takes no person from the caller. Refused for a key, a Guest and the demo. */
export async function showPracticeMeInOwn(actor: Actor, workspaceId: string, kind: unknown): Promise<ShowResult> {
  refuseInDemo(actor);
  if (actor.viaKey || actor.role === "guest" || typeof workspaceId !== "string" || (await practiceFor(workspaceId)) !== actor.personId) throw new PracticeRefused("This is only for your own Practice Workspace.");
  const own = await actorIn(workspaceId, actor.personId);
  if (!own || own.role === "guest") throw new PracticeRefused("This is only for your own Practice Workspace.");
  return showPracticeMe(own, kind);
}
