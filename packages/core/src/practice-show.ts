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
import { refuseInDemo } from "./demo";
import { deliverNotice } from "./deliveries";
import { yearStartFor } from "./fiscal-year";
import { isInstallationAdmin } from "./installation-admins";
import { claimSelfSend } from "./internal/self-send";
import { periodStart } from "./periods";
import { PracticeRefused, practiceFor } from "./practice";
import { ADMIN_ONLY, sampleWay, sendPracticeSample, type SampleResult } from "./practice-samples";
import { madeUpIn } from "./practice-responsive";
import { ask } from "./questions";
import { submitValue } from "./submissions";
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

type Candidate = { metricId: number; slug: string; name: string; period: Period; submitterId: string; code: string; workflowId: number | null };

/** Metrics the person sees, held by a made-up person of this Workspace: whom the person can be shown something by. */
async function candidates(actor: Actor): Promise<Candidate[]> {
  const ws = actor.workspaceId;
  const { data: tokens } = await db().from("tokens").select("code, metric_id, submitter_id").eq("workspace_id", ws).neq("submitter_id", actor.personId).is("stands_in_for", null).limit(500);
  const ids = [...new Set((tokens ?? []).map((t) => t.metric_id as number))];
  if (!ids.length) return [];
  const { data: metrics } = await db().from("metrics").select("id, slug, name, period, workflow_id").eq("workspace_id", ws).in("id", ids).eq("kind", "number").is("formula", null).is("archived_at", null).order("id").limit(200);
  const seen = await visibleMetricIds(ws, actor.personId, (await allSeriesFor(actor, { points: 1 })).metrics);
  const byId = new Map((metrics ?? []).map((m) => [m.id as number, m]));
  const found: Candidate[] = [];
  for (const t of tokens ?? []) {
    const m = byId.get(t.metric_id as number);
    if (!m || !seen.has(m.id as number) || !(await madeUpIn(ws, t.submitter_id as string))) continue;
    found.push({ metricId: m.id as number, slug: m.slug as string, name: m.name as string, period: m.period as Period, submitterId: t.submitter_id as string, code: t.code as string, workflowId: (m.workflow_id as number | null) ?? null });
  }
  return found;
}

async function nameOf(personId: string): Promise<string> {
  const { data } = await db().from("profiles").select("name").eq("id", personId).maybeSingle();
  return (data?.name as string | undefined) ?? "A made-up person";
}

/** Workflows with an approval step that has the person as Approver. */
async function approvedByPerson(actor: Actor): Promise<Set<number>> {
  const { data } = await db().from("workflows").select("id, config").eq("workspace_id", actor.workspaceId);
  const ids = new Set<number>();
  for (const w of data ?? []) {
    const config = w.config as WorkflowConfig | null;
    if (config?.steps?.some((s) => s.type === "approve" && s.approvers.includes(actor.personId))) ids.add(w.id as number);
  }
  return ids;
}

/** The thing to do once the press has a place under the limit: who did it and a line about it, or null if nothing fit. */
type Do = () => Promise<{ by: string; what: string } | null>;

async function find(actor: Actor, kind: Exclude<ShowKind, "alert">, via: "slack" | "telegram"): Promise<Do> {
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
          await ask({ personId: c.submitterId, workspaceId: ws, role: "member" }, { metricId: c.metricId, assigneeId: actor.personId, period: await start(c), text: kind === "task" ? pick(TASKS) : pick(QUESTIONS), kind, via, ...(kind === "task" ? { due } : {}) });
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
      await deliverNotice(ws, { recipientId: actor.personId, senderId: c.submitterId, subject: `${by} submitted ${c.name}`, text: `${by} submitted a value for ${c.name}.`, link: `/metrics/${c.slug}`, via });
      return { by, what: `A notice that ${c.name} was submitted.` };
    };
  }
  // A value for approval: the made-up Submitter sends it as people do, so the Workflow asks the person to approve it, by the way they chose for approvals (their Delivery Preference).
  const mine = await approvedByPerson(actor);
  const withApproval = list.filter((c) => c.workflowId !== null && mine.has(c.workflowId));
  if (!withApproval.length) throw new PracticeRefused("None of your Metrics has a made-up person who sends numbers for you to approve.");
  return async () => {
    for (const c of withApproval) {
      const period = await start(c);
      const { data: last } = await db().from("observations").select("value").eq("workspace_id", ws).eq("metric_id", c.metricId).order("period_start", { ascending: false }).limit(1);
      const base = Number(last?.[0]?.value);
      if (!Number.isFinite(base)) continue;
      const value = Math.round(base * 1.05 * 100) / 100;
      try {
        const r = await submitValue({ source: "api", sender: c.code, text: String(value), value: { value }, period });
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
  const act = await find(actor, chosen, way);
  const claim = await claimSelfSend(actor.workspaceId, actor.personId, way, FAILED);
  if (!claim.ok) return { way, state: "limited", note: limitWords(claim.limit, claim.resetsAt, Date.now(), claim.perDay), by: null, what: "" };
  const done = await act();
  if (!done) throw new PracticeRefused(NOTHING);
  await audit(actor, { kind: "practice.shown", details: { way, shown: chosen } });
  return { way, state: "sent", note: null, ...done };
}
