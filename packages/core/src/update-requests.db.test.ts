// Update Requests and Provisional values (GLOSSARY; spec 0149) against the database: an early number is kept apart from
// the Observations, the ordinary asking stays, and only the people who may send a request can.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { myMetricsAnswer, oneMetricAnswer } from "./chat-answers";
import { homeAnswer } from "./chat-home";
import { createDashboard, placeWidget } from "./dashboards";
import { createDerivedMetric } from "./derived-metrics";
import { must, offeredSetup } from "./test/offered-fixtures";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { shiftPeriod } from "./periods";
import { dueDate } from "./workflow-rules";
import { proposeUpdateRequestWithKey } from "./api-update-requests";
import { provisionalValues, shownProvisional, updateAskAnswered } from "./provisional";
import { takeSnapshot } from "./snapshots";
import { submitValue } from "./submissions";
import { valuesOf, workspace } from "./test/db-fixtures";
import { createTotal } from "./total-changes";
import { journeyMessage } from "./webhook-journey";
import { createViewLink, openViewLink } from "./view-links";
import { createWebhook } from "./webhooks";
import { runWorkflows } from "./workflow-engine";
import { saveWorkflow, setAway, setStandIn } from "./workflows";
import { cancelUpdateRequest, previewUpdateRequest, sendUpdateRequest, updateProgress } from "./update-requests";

const prompts = async (metricId: number) => (await db().from("prompts").select("id, update_request_id, answered_at, submitter_id").eq("metric_id", metricId)).data ?? [];

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

describe("an Update Request", () => {
  let w: Awaited<ReturnType<typeof workspace>>;
  let owner: string, sara: string, other: string;
  let first: { id: number }, second: { id: number }, sum: { id: number };
  let code: string, sumCode: string;

  beforeAll(async () => {
    w = await workspace("Updates");
    owner = await w.person("owner");
    sara = await w.person("member");
    other = await w.person("member");
    first = await w.metric(owner, { name: "First", period: "month" });
    second = await w.metric(owner, { name: "Second", period: "month" });
    sum = await w.metric(owner, { name: "Added up", period: "month", in_period_aggregation: "sum" });
    code = await w.token(first.id, sara);
    await w.token(second.id, sara);
    sumCode = await w.token(sum.id, sara);
  });
  afterAll(async () => { await w.cleanup(); });

  it("is refused to a person who does not own the Metric and to a Guest", async () => {
    await expect(sendUpdateRequest(w.actor(other, "member"), { metricId: first.id })).rejects.toThrow();
    await expect(previewUpdateRequest(w.actor(owner, "guest"), { metricId: first.id })).rejects.toThrow();
  });

  it("is proposed to a key that may ask people, with the page to send it from, and nothing is sent", async () => {
    const key = (scopes: string[]) => ({ ...w.actor(owner, "owner"), key: { id: "0", scopes } });
    await expect(proposeUpdateRequestWithKey(key(["metrics:read"]), { metricId: first.id })).rejects.toThrow("actions:ask");
    const of = (await db().from("metrics").select("slug").eq("id", first.id).single()).data!;
    const proposal = await proposeUpdateRequestWithKey(key(["actions:ask", "metrics:read"]), { slug: String(of.slug) });
    expect(proposal.ask).toHaveLength(1);
    expect(proposal.path).toBe(`/metrics/${of.slug}?ask=today`);
    expect(await prompts(first.id)).toHaveLength(0);
  });

  it("asks the person once a day, and keeps the answer apart from the final numbers", async () => {
    const actor = w.actor(owner, "owner");
    expect((await previewUpdateRequest(actor, { metricId: first.id })).ask).toHaveLength(1);
    const sent = await sendUpdateRequest(actor, { metricId: first.id });
    expect(sent.asked).toBe(1);
    expect(await prompts(first.id)).toMatchObject([{ update_request_id: sent.id, submitter_id: sara }]);
    expect((await updateProgress(actor, { metricId: first.id }))[0]).toMatchObject({ total: 1, in: 0, mine: true });
    await expect(sendUpdateRequest(actor, { metricId: first.id })).rejects.toThrow();

    const r = await submitValue({ source: "web_form", sender: code, text: "40" });
    expect(r).toMatchObject({ ok: true, detail: expect.stringContaining("today's number") });
    expect(await valuesOf(first.id)).toEqual([]);
    expect(await provisionalValues(w.id, [first.id])).toMatchObject([{ value: 40, submitterId: sara }]);
    for (const answer of [await oneMetricAnswer(actor, first.id, "", "en"), await myMetricsAnswer(actor, "en"), await homeAnswer(actor, "en")]) expect(answer[0].text).toContain("40 (provisional, ");
    expect((await prompts(first.id))[0].answered_at).not.toBeNull();
    const { data: request } = await db().from("update_requests").select("told_at").eq("id", sent.id).single();
    expect(request!.told_at).not.toBeNull();
    expect((await previewUpdateRequest(actor, { metricId: first.id })).fresh).toHaveLength(1);
  });

  it("takes a reply to the Prompt of a cancelled request as early", async () => {
    const actor = w.actor(owner, "owner");
    const m = await w.metric(owner, { name: "Cancelled reply", period: "month" });
    const theirs = await w.token(m.id, sara);
    const sent = await sendUpdateRequest(actor, { metricId: m.id });
    const [prompt] = await prompts(m.id);
    await cancelUpdateRequest(actor, sent.id);
    const r = await submitValue({ source: "web_form", sender: theirs, text: "6", promptId: Number(prompt.id) });
    expect(r).toMatchObject({ ok: true });
    expect(await valuesOf(m.id)).toEqual([]);
    expect(await provisionalValues(w.id, [m.id])).toMatchObject([{ value: 6 }]);
  });

  it("keeps a correction and a late answer by a personal link early, unless the person was asked the ordinary way", async () => {
    const actor = w.actor(owner, "owner");
    const send = (sender: string, text: string) => submitValue({ source: "web_form", sender, text });
    const m = await w.metric(owner, { name: "Corrected early", period: "month" });
    const theirs = await w.token(m.id, sara);
    const sent = await sendUpdateRequest(actor, { metricId: m.id });
    await send(theirs, "6");
    // The first number closed the Prompt: the correction is still early.
    await send(theirs, "7");
    await cancelUpdateRequest(actor, sent.id);
    await send(theirs, "8");
    expect(await valuesOf(m.id)).toEqual([]);
    expect(await provisionalValues(w.id, [m.id])).toMatchObject([{ value: 8 }]);

    const late = await w.metric(owner, { name: "Cancelled link", period: "month" });
    const lateCode = await w.token(late.id, sara);
    await cancelUpdateRequest(actor, (await sendUpdateRequest(actor, { metricId: late.id })).id);
    await send(lateCode, "9");
    expect(await valuesOf(late.id)).toEqual([]);
    await deliverPrompt({ metricId: late.id, submitterId: sara, senderId: owner });
    await send(lateCode, "10");
    expect(await valuesOf(late.id)).toMatchObject([{ value: 10 }]);
  });

  it("is replaced by the final number", async () => {
    // Asked the ordinary way too, what the person sends is the period's number.
    await deliverPrompt({ metricId: first.id, submitterId: sara, senderId: owner });
    await submitValue({ source: "web_form", sender: code, text: "55" });
    expect(await valuesOf(first.id)).toMatchObject([{ value: 55 }]);
    expect(await provisionalValues(w.id, [first.id])).toEqual([]);
  });

  it("can be cancelled by the person who sent it, and then takes its asks away", async () => {
    const actor = w.actor(owner, "owner");
    const sent = await sendUpdateRequest(actor, { metricId: second.id });
    await expect(cancelUpdateRequest(w.actor(other, "member"), sent.id)).rejects.toThrow();
    await cancelUpdateRequest(actor, sent.id);
    expect((await db().from("prompts").select("id").eq("metric_id", second.id).is("answered_at", null)).data).toEqual([]);
    // A reply that comes after all is still early while the period runs.
    const late = (await db().from("prompts").select("id, period_start, submitter_id").eq("metric_id", second.id).limit(1).single()).data!;
    expect(await updateAskAnswered(w.id, second.id, String(late.period_start), String(late.submitter_id), Number(late.id))).toEqual({ requestId: sent.id });
  });

  it("records a number of an add-up Metric as an ordinary one", async () => {
    await sendUpdateRequest(w.actor(owner, "owner"), { metricId: sum.id });
    await submitValue({ source: "web_form", sender: sumCode, text: "3" });
    expect(await valuesOf(sum.id)).toMatchObject([{ value: 3 }]);
    expect(await provisionalValues(w.id, [sum.id])).toEqual([]);
  });

  it("keeps a Stand-in's answer as the absent person's Provisional value", async () => {
    const tom = await w.person("member");
    const m = await w.metric(owner, { name: "Stood in", period: "month" });
    await w.token(m.id, sara);
    await w.token(m.id, tom);
    await setStandIn(w.actor(owner, "owner"), m.id, sara, tom);
    await setAway(w.actor(sara, "member"), sara, day(-1), day(10));
    await sendUpdateRequest(w.actor(owner, "owner"), { metricId: m.id });
    const asked = (await db().from("tokens").select("code").eq("metric_id", m.id).eq("submitter_id", tom).eq("stands_in_for", sara).single()).data!;
    const r = await submitValue({ source: "web_form", sender: asked.code, text: "7" });
    expect(r).toMatchObject({ ok: true, detail: expect.stringContaining("today's number") });
    expect(await valuesOf(m.id)).toEqual([]);
    expect(await provisionalValues(w.id, [m.id])).toMatchObject([{ value: 7, submitterId: sara }]);
  });

  it("takes a late reply to its Prompt as early while the period runs, and gives way to any value of the period", async () => {
    const m = await w.metric(owner, { name: "Late reply", period: "month" });
    await w.token(m.id, other);
    const sent = await sendUpdateRequest(w.actor(owner, "owner"), { metricId: m.id });
    const prompt = (await db().from("prompts").select("id, period_start").eq("metric_id", m.id).single()).data!;
    const ask = () => updateAskAnswered(w.id, m.id, String(prompt.period_start), other, Number(prompt.id));
    expect(await ask()).toEqual({ requestId: sent.id });
    await db().from("update_requests").update({ expires_on: day(-2) }).eq("id", sent.id);
    expect(await ask()).toEqual({ requestId: sent.id });
    await db().from("update_requests").update({ cancelled_at: new Date().toISOString() }).eq("id", sent.id);
    expect(await ask()).toEqual({ requestId: sent.id });
    // Once the period is over, what arrives is its number.
    expect(await updateAskAnswered(w.id, m.id, "2020-01-01", other, Number(prompt.id))).toBeNull();
    const early = await db().from("provisional_values").insert({ id: randomUUID(), workspace_id: w.id, metric_id: m.id, period_start: prompt.period_start, as_of: day(0), value: 9, source: "web_form" });
    expect(early.error).toBeNull();
    await db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: prompt.period_start, value: 3, submitter_id: other, source: "api", created_at: "2020-01-01T00:00:00Z" });
    expect(await ask()).toBeNull();
    expect(await provisionalValues(w.id, [m.id])).toEqual([]);
  });
});

describe("a Provisional value beside everything that counts", () => {
  const saved = process.env.ZIFFR_SECRETS_KEY;
  beforeAll(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 91).toString("base64"); });
  afterAll(() => { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved; });

  it("warns in the preview when the period already has an older value", async () => {
    const w = await workspace("Warns");
    try {
      const owner = await w.person("owner");
      const m = await w.metric(owner, { name: "Old", period: "year" });
      await w.token(m.id, await w.person("member"));
      const actor = w.actor(owner, "owner");
      expect((await previewUpdateRequest(actor, { metricId: m.id })).ask[0].detail).not.toContain("already");
      const today = new Date().toISOString().slice(0, 10);
      await db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: `${today.slice(0, 4)}-01-01`, value: 1, submitter_id: owner, source: "web_form", created_at: new Date(Date.now() - 5 * 86400000).toISOString() }).throwOnError();
      expect((await previewUpdateRequest(actor, { metricId: m.id })).ask[0].detail).toContain("already");
    } finally {
      await w.cleanup();
    }
  });

  it("leaves Snapshots, Totals and the usual asking as they were, and tells Webhooks it is provisional", async () => {
    const w = await workspace("Beside");
    try {
      const owner = await w.person("owner");
      const sara = await w.person("member");
      const config = { dueWorkingDays: 3, steps: [{ type: "remind" as const, daysBefore: 1 }] };
      const flow = await saveWorkflow(w.actor(owner, "owner"), null, "Close", config);
      const m = await w.metric(owner, { name: "Early", period: "month", workflow_id: flow, created_at: "2020-01-06T10:00:00Z" });
      const code = await w.token(m.id, sara);
      const actor = w.actor(owner, "owner");
      const total = await createTotal(actor, { name: "Sum of it", parts: [m.id] }, { recordCreated: async () => {}, promptSubmitter: async () => false });
      const dash = await createDashboard(actor, "Board");
      await placeWidget(actor, dash, { type: "metric", id: m.id });
      await placeWidget(actor, dash, { type: "metric", id: total.id });
      const { slug } = (await db().from("metrics").select("slug").eq("id", m.id).single()).data!;
      const doubled = await createDerivedMetric(actor, { name: "Doubled", formula: `{${slug}} * 2` });
      await placeWidget(actor, dash, { type: "metric", id: doubled.id });
      const { id: hook } = await createWebhook(actor, { name: "Ops", url: "https://example.com/hook", events: ["value.submitted", "value.recorded"] });

      await sendUpdateRequest(actor, { metricId: m.id });
      await submitValue({ source: "web_form", sender: code, text: "4321" });
      const period = `${day(0).slice(0, 8)}01`;
      expect(await provisionalValues(w.id, [m.id])).toMatchObject([{ value: 4321, period }]);
      expect(await valuesOf(m.id)).toEqual([]);
      expect(await valuesOf(total.id)).toEqual([]);

      // Worked out for display only; a Total counts only the parts the reader sees.
      expect(await shownProvisional(w.id, [doubled.id, total.id], false, () => true)).toMatchObject({ [doubled.id]: { value: 8642, period }, [total.id]: { value: 4321, period } });
      expect(await shownProvisional(w.id, [total.id])).toEqual({});
      expect(await shownProvisional(w.id, [total.id], false, (id) => id === total.id)).toEqual({});
      expect(await valuesOf(doubled.id)).toEqual([]);

      // A live View Link of a closed Total carries the Metric's early number and none of the Total's.
      const token = await createViewLink(actor, "dashboard", dash, { label: "Board", expires: day(10), frozen: false });
      const linked = await openViewLink(token);
      expect(Object.keys((linked as { data: { provisional?: object } }).data.provisional ?? {}).map(Number).sort()).toEqual([m.id, doubled.id].sort());

      const sends = (await db().from("webhook_sends").select("*").eq("webhook_id", hook)).data ?? [];
      expect(sends.map((r) => r.type).sort()).toEqual(["value.recorded", "value.submitted"]);
      for (const row of sends) {
        const message = await journeyMessage(row, { id: "evt", createdAt: new Date().toISOString(), workspaceId: w.id, source: { type: "app" }, type: row.type } as never);
        expect(JSON.stringify(message)).toContain('"provisional":true');
      }

      const next = new Date(`${period}T00:00:00Z`);
      next.setUTCMonth(next.getUTCMonth() + 1);
      const after = next.toISOString().slice(0, 10);
      const snapshot = await takeSnapshot(actor, dash, { kind: "month", start: period }, { today: after });
      const { data: kept } = await db().from("dashboard_snapshots").select("*").eq("id", snapshot).single();
      expect(JSON.stringify(kept)).not.toContain("4321");
      expect(JSON.stringify(kept)).not.toContain("8642");

      // The period is over and holds only the early number: it is asked for as always.
      await runWorkflows(w.id, after, owner);
      const usual = (await prompts(m.id)).filter((p) => p.update_request_id === null);
      expect(usual).toMatchObject([{ submitter_id: sara, answered_at: null }]);
      const { id: reminders } = await createWebhook(actor, { name: "Reminders", url: "https://example.com/reminders", events: ["value.reminded"] });
      await runWorkflows(w.id, shiftPeriod(dueDate(period, "month", config as never), "day", -1), owner);
      expect((await db().from("webhook_sends").select("type").eq("webhook_id", reminders)).data).toEqual([{ type: "value.reminded" }]);
    } finally {
      await w.cleanup();
    }
  });
});

describe("a key and a calculation over offered numbers without Beyond members", () => {
  const cleanups: (() => Promise<void>)[] = [];
  const saved = process.env.ZIFFR_SECRETS_KEY;
  beforeAll(async () => {
    process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 96).toString("base64");
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
  });
  afterAll(async () => {
    await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
    if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
  }, 120_000);

  it("is not found by its slug and left out of a dashboard's preview", async () => {
    const s = await offeredSetup(cleanups);
    await s.offer({ allow_calculations: true, beyond_members: false });
    const made = await createDerivedMetric(s.mine, { name: "Doubled", formula: `{offered:${s.metric.id}} * 2` });
    const board = await createDashboard(s.mine, "Numbers");
    await placeWidget(s.mine, board, { type: "spec", template: "number", metricIds: [made.id] });
    const key = { ...s.mine, key: { id: "0", scopes: ["actions:ask", "metrics:read", "dashboards:read"] } };
    const named = (p: { fresh: { metricId: number }[]; ask: { metricId: number }[]; derived: { metricId: number }[]; cannot: { metricId: number }[] }) => [...p.fresh, ...p.ask, ...p.derived, ...p.cannot].map((r) => r.metricId);

    expect(named(await previewUpdateRequest(s.mine, { dashboardId: board }))).toContain(made.id);
    await expect(proposeUpdateRequestWithKey(key, { slug: made.slug })).rejects.toThrow();
    expect(named(await proposeUpdateRequestWithKey(key, { dashboardId: board }))).not.toContain(made.id);
  }, 120_000);
});

describe("an Update Request in a Showcase Workspace", () => {
  it("lets nothing out: the ask stays in Ziffr", async () => {
    const mark = `s-${randomUUID().slice(0, 8)}`;
    const org = (await db().from("organisations").insert({ name: mark, showcase_id: mark }).select("id").single().throwOnError()).data!.id as string;
    const w = await workspace("Shown", { showcase: mark, organisation: org });
    const ownerId = `t-${randomUUID()}`;
    try {
      // A Showcase Workspace's Owner is an Installation Admin; everybody else is made up.
      const owner = ownerId;
      await db().from("profiles").insert({ id: owner, name: "Admin", role: "", color: "#000" }).throwOnError();
      await db().from("installation_admins").insert({ person_id: owner }).throwOnError();
      await db().from("memberships").insert({ workspace_id: w.id, user_id: owner, role: "owner" }).throwOnError();
      const sara = await w.madeUp("member");
      const m = await w.metric(owner, { name: "Shown number", period: "month" });
      await w.token(m.id, sara);
      expect((await sendUpdateRequest(w.actor(owner, "owner"), { metricId: m.id })).asked).toBe(1);
      const sent = (await db().from("deliveries").select("*").eq("workspace_id", w.id).throwOnError()).data ?? [];
      expect(sent.length).toBeGreaterThan(0);
      for (const d of sent) expect(d).toMatchObject({ mail_state: "outbox", sent_at: null, last_error: "Showcase Workspace: nothing is sent." });
    } finally {
      await w.cleanup();
      await db().from("installation_admins").delete().eq("person_id", ownerId);
      await db().from("organisations").delete().eq("id", org);
    }
  });
});
