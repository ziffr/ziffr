// The real-database side of the Period Figure sequences (spec 0110 "How we prove it", tickets H1 and H4; GLOSSARY: Period Figure,
// In-period Aggregation): one Workspace and, per sequence, one Metric driven through the core. Shared by the pull-request test
// (period-figure-sequences.db.test.ts) and the nightly soak (period-figure-soak.soak.ts) so both walk the very same path.
import { afterAll, vi } from "vitest";
// Imported first: "../access" and "../deliveries" import the engine in a circle.
import "../workflow-engine";
import { submitObservation } from "../api-submissions";
import { db } from "../db";
import { periodStart, shiftPeriod, JANUARY } from "../periods";
import { decideCorrection, submissionEffects, type SubmissionEffects } from "../submissions";
import { undoValue } from "../undo-value";
import { opened, workspace } from "./db-fixtures";
import type { FigureAdapter, Op, Outcome } from "./period-figure-harness";
import type { SubmissionRule } from "../types";

const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

export type Fixture = Awaited<ReturnType<typeof fixture>>;
/** One Workspace with an Owner and a Submitter, shared by all sequences; each sequence gets a Metric of its own. */
export async function fixture() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member");
  return { w, owner, ann };
}

/** Today's path: submit, Undo, Lock and Corrections through the core, one Metric under one In-period Aggregation. The values are sealed or not as the Installation has it; the core's normal path is the only one used. */
export async function todaysPath({ w, owner, ann }: Fixture, rule: SubmissionRule): Promise<FigureAdapter> {
  const m = await w.metric(owner, { submission_rule: rule });
  await w.token(m.id, ann);
  await w.share(m.id, ann);
  const as = w.actor(ann, "member");
  const proposals: number[] = [];
  const effects: SubmissionEffects = {
    notifyCorrection: vi.fn(async (c: { actionId: number }) => { proposals.push(c.actionId); }),
    afterValue: submissionEffects.afterValue,
  };
  // The restart of a step: nothing is kept between steps but what the database holds, so the next step builds its Actor anew.
  let actor = as;
  return {
    async apply(op: Op): Promise<Outcome> {
      if (op.kind === "restart") { actor = w.actor(ann, "member"); return "restarted"; }
      if (op.kind === "submit") {
        const r = await submitObservation(actor, m.slug, { value: op.value, period }, effects);
        if (r.ok) return "recorded";
        return r.reason === "locked" ? "proposed" : "rejected";
      }
      if (op.kind === "undo") return undoValue(actor, { metric: m.slug, period }).then(() => "undone" as const, () => "undo_refused" as const);
      if (op.kind === "lock") {
        // A period that was opened again by a Correction has its row already: it is locked again by setting the state.
        const { data: now } = await db().from("period_states").select("state").eq("metric_id", m.id).eq("period_start", period).maybeSingle();
        if (now?.state === "locked") return "ignored";
        const { data: had } = await db().from("period_states").update({ state: "locked" }).eq("metric_id", m.id).eq("period_start", period).select("metric_id");
        if (!had?.length) await db().from("period_states").insert({ metric_id: m.id, period_start: period, state: "locked" });
        return "locked";
      }
      const actionId = proposals.shift();
      if (actionId === undefined) return "ignored";
      const { data: msg } = await db().from("thread_messages").select("id").eq("action_id", actionId).single();
      await decideCorrection(w.actor(owner, "owner"), msg!.id as number, op.accept, { notifyDecision: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
      return "decided";
    },
    async figure() {
      const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", m.id).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
      const rows = await opened("observations", w.id, data);
      return rows.length ? Number(rows[0].value) : null;
    },
  };
}

