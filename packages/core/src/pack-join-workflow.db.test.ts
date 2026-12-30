// The GitHub repository Starter Kit's numbers and its Workflow, against the real database (GLOSSARY: Pack, Feed,
// Workflow, Metric): nothing waits or mails while nobody provides them, the weekly ones join once a Feed does, and
// the daily ones stay off.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { actorForKey, createAccessKey } from "./access-keys";
import type { KeyActor } from "./actor";
import { setSubmittersWithKey } from "./api-metrics";
import { checklistPausedWhy } from "./checklist";
import { db } from "./db";
import { confirmFeedProposal, feedProposalFingerprint, proposeFeed, viewFeedProposal } from "./feed-proposals";
import { setFeedSchedule } from "./feed-schedule";
import { feedTemplates } from "./feed-template-download";
import { addFeedToMetric, createFeed, createFeedKey } from "./feeds";
import { installIncludedPack } from "./included-packs";
import { packSetupOptions, setUpFromPack } from "./pack-setup";
import { makePackFeedKey } from "./pack-set-up-next";
import { packProviders, setPackProviders } from "./pack-after-providers";
import { startPackStep, type PackStartResult } from "./pack-start";
import type { StartChoices } from "./pack-start-steps";
import { opened, workspace } from "./test/db-fixtures";
import { runWorkflows } from "./workflow-engine";

// The real functions, so that one test can make the last step of a set-up fail.
vi.mock("./feeds", async (original) => {
  const real = await original<typeof import("./feeds")>();
  return { ...real, createFeedKey: vi.fn(real.createFeedKey) };
});
vi.mock("./feed-schedule", async (original) => {
  const real = await original<typeof import("./feed-schedule")>();
  return { ...real, setFeedSchedule: vi.fn(real.setFeedSchedule) };
});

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
  expect(metrics.filter((m) => m.period === "week")).toHaveLength(21);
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
    const names: (string | null)[] = [];
    for (const m of await metricsOf(t.w.id)) names.push(await addFeedToMetric(t.by, m.id, feed.id));
    // The person is told which Workflow, for each weekly one.
    expect(names.filter((n) => n === "Weekly repository snapshot")).toHaveLength(21);
    await expectAsking(t);
  });

  it("moves nothing when an Access Key that may only edit Metrics connects the Feed", async () => {
    const t = await installed();
    const feed = await createFeed(t.by, "GitHub");
    const made = await createAccessKey(t.by, { name: "Script", scopes: ["metrics:edit"], expiresOn: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) });
    const key = (await actorForKey(made.secret)) as KeyActor;
    const weekly = (await db().from("metrics").select("slug").eq("workspace_id", t.w.id).eq("period", "week").limit(1).single().throwOnError()).data!;
    expect((await setSubmittersWithKey(key, weekly.slug, { add: [feed.id] })).added).toBe(1);
    expect((await metricsOf(t.w.id)).filter((m) => m.workflow_id === t.flow)).toEqual([]);
  });

  it("leaves no Metric on the Workflow when the Feed Key cannot be made", async () => {
    const t = await installed();
    vi.mocked(createFeedKey).mockRejectedValueOnce(new Error("No key."));
    await expect(makePackFeedKey(t.by, t.install)).rejects.toThrow("No key.");
    expect((await metricsOf(t.w.id)).filter((m) => m.workflow_id === t.flow)).toEqual([]);
  });

  it("says at a Feed proposal which Workflow a confirm joins, and joins only when the whole confirm succeeded", async () => {
    const t = await installed();
    const made = await createAccessKey(t.by, { name: "Helper", scopes: ["feeds:propose"], expiresOn: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) });
    const key = (await actorForKey(made.secret)) as KeyActor;
    const weekly = (await db().from("metrics").select("id, slug").eq("workspace_id", t.w.id).eq("period", "week").limit(1).single().throwOnError()).data!;
    const template = feedTemplates().find((x) => !x.figures.length && !x.period && !x.sheet)!;
    const challenge = createHash("sha256").update(randomBytes(48).toString("base64url")).digest("base64url");
    const p = await proposeFeed(key, { feed: { name: "Proposed" }, metrics: [{ metric: weekly.slug }], template: template.id, codeChallenge: challenge, returnPort: 8765, schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "Europe/Berlin" }, "https://ziffr.example.test");
    const view = await viewFeedProposal(t.by, p.id);
    expect(view.metrics.map((m) => m.joins)).toEqual(["Weekly repository snapshot"]);
    const seen = feedProposalFingerprint(view);

    vi.mocked(setFeedSchedule).mockRejectedValueOnce(new Error("No schedule."));
    await expect(confirmFeedProposal(t.by, p.id, { seen })).rejects.toThrow("No schedule.");
    expect((await metricsOf(t.w.id)).filter((m) => m.workflow_id === t.flow)).toEqual([]);

    expect((await confirmFeedProposal(t.by, p.id, { seen })).joined).toEqual(["Weekly repository snapshot"]);
    expect((await metricsOf(t.w.id)).filter((m) => m.workflow_id === t.flow).map((m) => m.id)).toEqual([weekly.id]);
  });

  it("keeps the daily ones off the Workflow when people are chosen to provide the numbers", async () => {
    const t = await installed();
    await setPackProviders(t.by, t.install, [{ who: "me" }], (await packProviders(t.by, t.install)).numbers.map((n) => n.id));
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
