// Seeded sequences of State Feeds against the real database (spec 0110 "How we prove it", ticket 7; GLOSSARY: Feed, Period Figure,
// In-period Aggregation, Undo, Correction). Two State Feeds and a person on one Sum Metric: after every step the answer and the stored figure must equal the
// reference model's (test/period-figure-harness.ts FeedStateModel). PERIOD_FIGURE_RUNS sets the number of sequences, PERIOD_FIGURE_SEED replays.
// A Correction checks that a Feed's mark stays when its rows are voided. No sequence brings a Feed's rows back by Undo (that needs a stored figure that no longer
// matches its Raw Records): feed-state.db.test.ts covers it.
import { afterAll, describe, expect, it, vi } from "vitest";
import "./workflow-engine";
import type { FeedActor } from "./actor";
import { actorForSecret } from "./access-keys";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, setFeedWinsOverPeople, submitFeedObservations, type FeedItem } from "./feeds";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { rollUpJob } from "./raw-roll-up";
import { readForReplacing, replaceValue } from "./replace-value";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { opened, workspace } from "./test/db-fixtures";
import { FeedStateModel, generateStateOps, sequenceRun, type StateOp, type StateOutcome } from "./test/period-figure-harness";
import { Refused } from "./actor";
import { undoValue } from "./undo-value";

const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });
const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -3);
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const answer = (status: string): StateOutcome => (status === "recorded" ? "recorded" : status === "unchanged" ? "unchanged" : "refused");

describe("State Feed sequences against the reference model", () => {
  const { runs, seed } = sequenceRun();
  const count = Math.min(runs, 60);
  console.info(`feed-state sequences: PERIOD_FIGURE_SEED=${seed} PERIOD_FIGURE_RUNS=${count}`);

  it(`keeps the answers and the stored figure equal to the model's after every step (${count} sequences)`, { timeout: 30 * 60_000 }, async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const owner = await w.person("owner"); const ann = await w.person("member");
    for (let i = 0; i < count; i++) {
      const sequenceSeed = seed + i;
      const m = await w.metric(owner, { in_period_aggregation: "sum", submission_rule: "overwrite", raw_roll_up_days: 1 });
      await w.token(m.id, ann); await w.share(m.id, ann);
      const feeds: FeedActor[] = [];
      for (const n of [0, 1]) {
        const { id } = await createFeed(w.actor(owner), `Feed ${n}`, "state");
        await addFeedToMetric(w.actor(owner), m.id, id);
        // The model is the "off" behaviour (a changed set after a person's edit is refused); the switch has its own tests in feed-state.db.test.ts.
        await setFeedWinsOverPeople(w.actor(owner), id, false);
        const { secret } = await createFeedKey(w.actor(owner), id, { name: "k", expiresOn: inDays(30) });
        feeds.push((await actorForSecret(secret)) as FeedActor);
      }
      const model = new FeedStateModel();
      const said: string[] = [];
      const newest = async () => (await db().from("observations").select("id, value, value_sealed").eq("metric_id", m.id).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1)).data;
      const run = async (op: StateOp): Promise<StateOutcome> => {
        const items = (values: readonly number[]): FeedItem[] => values.map((value) => ({ metric: m.slug, period, value }));
        if (op.kind === "set") return answer((await submitFeedObservations(feeds[op.feed], items(op.values), quiet()))[0].status);
        if (op.kind === "empty") return answer((await submitFeedObservations(feeds[op.feed], [{ metric: m.slug, period, empty: true }], quiet()))[0].status);
        if (op.kind === "emptyUnflagged") return answer((await submitFeedObservations(feeds[op.feed], [{ metric: m.slug, period }], quiet()))[0].status);
        if (op.kind === "person") return (await submitObservation(w.actor(ann, "member"), m.slug, { value: op.value, period }, quiet())).ok ? "recorded" : "refused";
        if (op.kind === "undoPerson") {
          try { await undoValue(w.actor(ann, "member"), { metric: m.slug, period }); return "undone"; }
          catch (e) { if (e instanceof Refused) return "refused"; throw e; }
        }
        if (op.kind === "correction") {
          const row = (await newest())?.[0];
          if (!row) return "ignored";
          const place = { workspaceId: w.id, metricId: m.id, period };
          await replaceValue(place, (await readForReplacing(place, Number(row.id)))!, op.value, false);
          return "corrected";
        }
        if (op.kind === "rollup") { await rollUpJob(new Date()); return "ignored"; }
        return "ignored";
      };
      for (const op of generateStateOps(sequenceSeed)) {
        const expected = model.apply(op);
        const got = await run(op);
        said.push(`${JSON.stringify(op)} -> ${got}`);
        const where = `replay with PERIOD_FIGURE_SEED=${sequenceSeed} PERIOD_FIGURE_RUNS=1\n${said.join("\n")}`;
        expect(got, `answer: ${where}`).toBe(expected);
        const rows = await opened("observations", w.id, await newest());
        expect(rows.length ? Number(rows[0].value) : null, `figure: ${where}`).toBe(model.figure());
      }
    }
  });
});
