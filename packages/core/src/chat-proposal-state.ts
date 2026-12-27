// What a Chat Proposal needs to know about the state of a Metric before it is made (GLOSSARY: Chat Proposal, Undo, In-period Aggregation,
// Approval; spec 0123, "The design" step 3). Read AS THE ASKER, so that what the summary says and what the executor's stale check compares
// is only what the asker may read: their own readable value (the API's own `listObservations`), "a value is there", or nothing for an add-up
// Metric, whose total a Submitter never sees. Nothing here writes; the core repeats every check for real when the person confirms.
import { visibleToPrograms } from "./access";
import { Forbidden, type Actor } from "./actor";
import { REFUSED } from "./api-submissions";
import { listObservations } from "./api";
import { contextOf } from "./capture";
import { db } from "./db";
import { periodsNamed } from "./capture-reading";
import { workspaceNameOf } from "./chat-people";
import type { BeforeState } from "./chat-proposal-summary";
import { undoOffers } from "./undo-offer";
import { getMetrics } from "./workspace-data";
import { valueOutlook } from "./workflow-engine";
import { combinesValues } from "./metric-choices";

/** What the executor's stale check compares later: the summary's own facts, as the asker may read them. */
export type SeenState = { seen: "empty" | "value" | "unknown"; value?: number };

/** The state of one Metric and period before a value is recorded, or the words that refuse it. */
export type ChatRecordState =
  | { ok: true; addsUp: boolean; waits: boolean; mayWait?: boolean; before: BeforeState; mayReadBefore: boolean; seen: SeenState }
  | { ok: false; words: string };

/** A Metric the asker sees, or null: one they may not see answers as one that does not exist. */
async function visibleMetric(actor: Actor, slug: string) {
  const metrics = await getMetrics(actor.workspaceId);
  const metric = metrics.find((m) => m.slug === slug);
  if (!metric || !(await visibleToPrograms(actor.workspaceId, actor.personId, metrics)).has(metric.id)) return null;
  return metric;
}

/** Whether a value for the period `start` waits for approval, or may (an Approve step for unusual values only). Only a real Approver counts: `approver` is
 * left empty where nobody but the asker is named, and then the value is recorded or self-checked at once. */
export function approvalOutlook(outlook: Awaited<ReturnType<typeof valueOutlook>>, start: string): { waits: boolean; mayWait: boolean } {
  const open = Boolean(outlook?.approver) && !outlook?.soFar?.(start);
  return { waits: open && Boolean(outlook?.every), mayWait: open && !outlook?.every && outlook?.check != null };
}

/** What recording a value for this Metric and period would meet now: the rule for a second value, a locked period, the Approval rule and
 * what the asker may read of what stands there. The Metric must be one the caller already found among the asker's writable ones. */
export async function chatRecordState(actor: Actor, slug: string, start: string): Promise<ChatRecordState> {
  const metric = await visibleMetric(actor, slug);
  if (!metric || metric.archived_at) return { ok: false, words: "I could not find that Metric." };
  const { data: locked } = await db().from("period_states").select("state").eq("workspace_id", actor.workspaceId).eq("metric_id", metric.id).eq("period_start", start).eq("state", "locked").maybeSingle();
  if (locked) return { ok: false, words: "That period is locked, so I cannot prepare a value for it." };
  const addsUp = metric.submission_rule === "add";
  let before: BeforeState = { kind: "unknown" };
  let seen: SeenState = { seen: "unknown" };
  // A figure made from several people's values is not read: the asker may have sent only one of them.
  if (!combinesValues(metric)) {
    // As the API shows it to the asker (visibility is listObservations' own); a refusal to read leaves the state unknown.
    try {
      const now = (await listObservations(actor, slug, { from: start, to: start, limit: 1 })).items[0];
      if (now) { before = { kind: "value", value: now.value }; seen = { seen: "value", value: now.value }; }
      else { before = { kind: "empty" }; seen = { seen: "empty" }; }
    } catch (e) { if (!(e instanceof Forbidden)) throw e; }
    if (before.kind !== "empty" && before.kind !== "unknown" && metric.submission_rule === "reject") return { ok: false, words: REFUSED.rejected_duplicate };
  }
  // A Metric without a Workflow gives null (its values are published as they come); a failure to read is not "no approval": nothing is promised then.
  let outlook: Awaited<ReturnType<typeof valueOutlook>>;
  try { outlook = await valueOutlook(metric.id, actor.personId); } catch { return { ok: false, words: "I could not read how this Metric is approved, so I cannot prepare a value for it." }; }
  return { ok: true, addsUp, ...approvalOutlook(outlook, start), before, mayReadBefore: before.kind === "value", seen };
}

/** The periods of this Metric that the person's message names, as first days: the same span, or a day inside one. A model's period counts only
 * where it is among them. Pure reading of the person's own words with Ziffr's period reader. */
export async function chatPeriodsNamed(actor: Actor, slug: string, message: string): Promise<string[]> {
  const metric = await visibleMetric(actor, slug);
  if (!metric) return [];
  return periodsNamed([message], metric.period, await contextOf(actor.workspaceId));
}

/** The value an Undo would take back, as the asker may undo it now: the id of the recording they were offered, its period and label. The latest
 * recording of the asker's own for the period `start`, or the latest recorded period when `start` is null; null where there is nothing to take back. */
export async function chatUndoTarget(actor: Actor, slug: string, start: string | null): Promise<{ recording: number; period: string; label: string } | null> {
  const metric = await visibleMetric(actor, slug);
  if (!metric) return null;
  const offers = await undoOffers(actor, metric.id, start ?? undefined);
  const latest = offers.reduce<(typeof offers)[number] | null>((best, o) => (!best || o.recording > best.recording ? o : best), null);
  return latest ? { recording: latest.recording, period: latest.period, label: latest.periodLabel } : null;
}

/** The Workspace's name where the person is in more than one (a member or a Contact), so a summary says where a value would go; else undefined. */
export async function workspaceNameWhenSeveral(actor: Actor): Promise<string | undefined> {
  const [members, contacts] = await Promise.all([
    db().from("memberships").select("workspace_id").eq("user_id", actor.personId),
    db().from("contacts").select("workspace_id").eq("person_id", actor.personId),
  ]);
  const all = new Set([...(members.data ?? []), ...(contacts.data ?? [])].map((r) => String(r.workspace_id)));
  return all.size > 1 ? await workspaceNameOf(actor.workspaceId) : undefined;
}
