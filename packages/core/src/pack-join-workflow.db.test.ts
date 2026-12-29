// The GitHub repository Starter Kit's numbers and its Workflow, against the real database (GLOSSARY: Pack, Feed,
// Workflow, Metric): nothing waits or mails while nobody provides them, the weekly ones join once a Feed does, and
// the daily ones stay off.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checklistPausedWhy } from "./checklist";
import { db } from "./db";
import { addFeedToMetric, createFeed } from "./feeds";
import { installIncludedPack } from "./included-packs";
import { packSetupOptions, setUpFromPack } from "./pack-setup";
import { makePackFeedKey } from "./pack-set-up-next";
import { setPackProviders } from "./pack-after-providers";
import { startPackStep, type PackStartResult } from "./pack-start";
import type { StartChoices } from "./pack-start-steps";
import { opened, workspace } from "./test/db-fixtures";
import { runWorkflows } from "./workflow-engine";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const KIT = { included: "ziffr/github-repository" } as const;
const confirmed = { confirmed: { assistantTexts: true } };
const today = () => new Date().toISOString().slice(0, 10);

/** The Kit set up by its Owner with nobody providing its numbers yet. */
async function installed(choices: StartChoices = { providers: [], source: "system", ...confirmed }) {
  const w = await workspace("Kit");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner", { email: `owner-${randomUUID().slice(0, 8)}@example.test` });
  const by = w.actor(owner);
  let step = await startPackStep(by, KIT, choices);
  for (let i = 0; !step.done && i < 20; i++) step = await startPackStep(by, KIT, choices, step.run);
  if (!step.done) throw new Error("The set-up did not finish.");
  const result: PackStartResult = step.result;
  const flow = (await db().from("workflows").select("id").eq("workspace_id", w.id).eq("name", "Weekly repository snapshot").single().throwOnError()).data!.id as number;
  return { w, owner, by, flow, install: result.pack.installId };
}

const metricsOf = async (ws: string) => (await db().from("metrics").select("id, period, workflow_id").eq("workspace_id", ws).throwOnError()).data!;
const noticeSubjects = async (ws: string, person: string) => (await opened("deliveries", ws, (await db().from("deliveries").select("id, subject").eq("workspace_id", ws).eq("recipient_id", person).eq("kind", "notice")).data)).map((d) => String(d.subject));
const paused = async (flow: number) => (await db().from("workflow_step_runs").select("id").eq("workflow_id", flow).eq("kind", "paused")).data ?? [];

/** The weekly numbers are on the Workflow, the daily ones are not, and a day's run leaves nothing waiting. */
async function expectAsking(t: Awaited<ReturnType<typeof installed>>) {
  const metrics = await metricsOf(t.w.id);
  expect(metrics.filter((m) => m.period === "week")).toHaveLength(20);
  expect(metrics.filter((m) => m.period === "week" && m.workflow_id !== t.flow)).toEqual([]);
  expect(metrics.filter((m) => m.period === "day" && m.workflow_id === t.flow)).toEqual([]);
  await runWorkflows(t.w.id, today(), t.owner);
  expect((await noticeSubjects(t.w.id, t.owner)).filter((s) => s.includes("waits"))).toEqual([]);
  expect(await paused(t.flow)).toEqual([]);
  expect(await checklistPausedWhy(t.by, t.flow)).toBeNull();
}

describe("the GitHub repository Starter Kit", () => {
  it("mails nothing while nobody provides its numbers, and joins the weekly ones when its Feed Key is made", async () => {
    const t = await installed();
    expect((await metricsOf(t.w.id)).filter((m) => m.workflow_id === t.flow)).toEqual([]);
    await runWorkflows(t.w.id, today(), t.owner);
    expect(await noticeSubjects(t.w.id, t.owner)).toEqual([]);
    expect(await checklistPausedWhy(t.by, t.flow)).toBe("none");

    await makePackFeedKey(t.by, t.install);
    await expectAsking(t);
  });

  it("joins the weekly ones when a Feed is connected to each Metric later", async () => {
    const t = await installed();
    const feed = await createFeed(t.by, "GitHub");
    for (const m of await metricsOf(t.w.id)) await addFeedToMetric(t.by, m.id, feed.id);
    await expectAsking(t);
  });

  it("keeps the daily ones off the Workflow when people are chosen to provide the numbers", async () => {
    const t = await installed();
    await setPackProviders(t.by, t.install, [{ who: "me" }]);
    const metrics = await metricsOf(t.w.id);
    expect(metrics.filter((m) => m.period === "day" && (m.workflow_id === t.flow || m.workflow_id === null))).toEqual([]);
    await expectAsking(t);
  });

  it("keeps the daily ones off the Workflow in the detailed set-up with a Feed, and still asks who submits one", async () => {
    const w = await workspace("Kit");
    cleanups.push(w.cleanup);
    const owner = await w.person("owner", { email: `owner-${randomUUID().slice(0, 8)}@example.test` });
    const by = w.actor(owner);
    const install = await installIncludedPack(by, KIT.included, { assistantTexts: true });
    const options = await packSetupOptions(by, install);
    const feed = await createFeed(by, "GitHub");
    await setUpFromPack(by, install, { metrics: options.entries.map((e) => e.key), feed: feed.id, submitters: [owner], askElsewhere: true, workflow: { key: "weekly-repository-snapshot", approvers: [] } });
    const flow = (await db().from("workflows").select("id").eq("workspace_id", w.id).eq("name", "Weekly repository snapshot").single().throwOnError()).data!.id as number;
    await expectAsking({ w, owner, by, flow, install });
    expect((await metricsOf(w.id)).filter((m) => m.period === "day" && m.workflow_id === null)).toEqual([]);
  });

  it("keeps the daily ones off the Workflow when people are chosen at the set-up", async () => {
    await expectAsking(await installed({ providers: [{ who: "me" }], source: "typed", ...confirmed }));
  });
});
