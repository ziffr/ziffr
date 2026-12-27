// Where used against the real database (spec 0120; GLOSSARY: Where used): what is gathered across an Organisation, and what each person is
// given of it.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, Refused, type Actor, type KeyActor, type Scope } from "./actor";
import { saveToPool } from "./dashboards";
import { db } from "./db";
import { boundFlow, collapseUnseen, FLOW_PER_MINUTE, metricFlow, metricFlowStructure, metricFlowWithKey, mayAskStructure, type CutNode, type FlowNode, type MetricFlow } from "./metric-flow";
import { FLOW_GATHERED, FLOW_STEPS, FLOW_WALK, gatherFlow } from "./metric-flow-gather";
import { forgetWorkspaceKey } from "./workspace-keys";
import { organisationIdOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 91).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const insert = async (table: string, row: Record<string, unknown>) => ((await must(db().from(table).insert(row).select("*").single())) as { id: number }).id;

async function setup(organisations: { src?: string; other?: string } = {}) {
  const src = await workspace("Source dept", { organisation: organisations.src }); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const other = await workspace("Elsewhere Org", { organisation: organisations.other }); cleanups.push(async () => { forgetWorkspaceKey(other.id); await other.cleanup(); });
  const owner = await src.person("owner");
  const member = await src.person("member");
  const guest = await src.person("guest");
  const stranger = await other.person("owner");
  const centre = await src.metric(owner, { name: "Pipeline" });
  const calculated = await src.metric(owner, { name: "Secret forecast", formula: `{${centre.slug}} * 2` });
  const further = await src.metric(owner, { name: "Secret further", formula: `{${calculated.slug}} + 1` });
  await src.share(centre.id, member);
  await src.value(centre.id, "2026-01-01", 10);

  const dashboard = await insert("dashboards", { name: "Secret board", owner_id: owner, workspace_id: src.id });
  const widget = (over: Record<string, unknown>) => insert("widgets", { owner_id: owner, dashboard_id: dashboard, workspace_id: src.id, template: "line", metric_ids: [centre.id], ...over });
  await widget({ title: "Secret title" });
  await widget({ template: "analysis", settings: { analysis: { entry: "x", slots: {}, settings: {} } } });
  const deck = await insert("decks", { name: "Secret deck", owner_id: owner, workspace_id: src.id, made: true, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: ["cover", "table"].map((type, i) => ({ id: `sl_${i + 1}`, type, metrics: i ? [centre.id] : [], options: {}, headline: null, hidden: false, answers: [] })) } });

  const target = randomUUID();
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: await organisationIdOf(src.id), accepts_offers: true }));
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); });
  const offer = ((await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target, metric_id: centre.id, created_by: owner }).select("id").single())) as { id: string }).id;
  const targetDashboard = await insert("dashboards", { name: "Secret company board", owner_id: owner, workspace_id: target });
  await insert("widgets", { owner_id: owner, dashboard_id: targetDashboard, workspace_id: target, template: "line", metric_ids: [centre.id] });
  // Another Organisation naming the same ids is not part of the flow.
  const foreignDashboard = await insert("dashboards", { name: "Foreign board", owner_id: stranger, workspace_id: other.id });
  await insert("widgets", { owner_id: stranger, dashboard_id: foreignDashboard, workspace_id: other.id, template: "line", metric_ids: [centre.id] });

  const actor = (id: string, role: Actor["role"]): Actor => src.actor(id, role);
  return { src, foreignWorkspace: other.id, stranger, owner, member, guest, centre, calculated, further, dashboard, deck, target, offer, targetDashboard, foreignDashboard, actor };
}

const of = (flow: MetricFlow, kind: FlowNode["kind"]) => flow.nodes.filter((n) => n.kind === kind);

describe("gatherFlow", () => {
  it("reads the whole Organisation and nothing of another", async () => {
    const s = await setup();
    const got = (await gatherFlow(s.centre.id))!;
    const keys = got.nodes.map((n) => n.key);
    expect(keys).toEqual(expect.arrayContaining([`metric:${s.centre.id}`, `metric:${s.calculated.id}`, `metric:${s.further.id}`, `dashboard:${s.dashboard}`, `dashboard:${s.targetDashboard}`, `deck:${s.deck}`, `offer:${s.offer}`]));
    expect(keys).not.toContain(`dashboard:${s.foreignDashboard}`);
    const column = (key: string) => got.nodes.find((n) => n.key === key)!.column;
    expect([column(`metric:${s.calculated.id}`), column(`metric:${s.further.id}`), column(`dashboard:${s.dashboard}`), column(`deck:${s.deck}`), column(`offer:${s.offer}`)]).toEqual([3, 3, 4, 5, 5]);
    expect(got.nodes.find((n) => n.key === `metric:${s.further.id}`)!.step).toBe(2);
    expect(got.nodes.filter((n) => n.kind === "analysis")).toHaveLength(1);
  });

  it("follows four steps of calculated Metrics and counts the rest", async () => {
    const s = await setup();
    let last = s.further.slug;
    for (let i = 0; i < 4; i++) last = (await s.src.metric(s.owner, { formula: `{${last}} + 1` })).slug;
    const got = (await gatherFlow(s.centre.id))!;
    expect(got.nodes.filter((n) => n.kind === "metric" && n.column === 3)).toHaveLength(4);
    expect(got.beyond).toBe(2);
  });

  it("stops walking past its cap and says there is more", async () => {
    const s = await setup();
    let last = s.further.slug;
    for (let i = 0; i < FLOW_WALK - 1; i++) last = (await s.src.metric(s.owner, { formula: `{${last}} + 1` })).slug;
    const got = (await gatherFlow(s.centre.id))!;
    expect(got.truncated).toBe(true);
    expect(got.beyond).toBe(FLOW_WALK - FLOW_STEPS);
  });

  it("gathers no more boxes than its cap", async () => {
    const s = await setup();
    await must(db().from("decks").insert(Array.from({ length: FLOW_GATHERED }, (_, i) => ({ name: `d${i}`, owner_id: s.owner, workspace_id: s.src.id, document: { store: { "shape:0": { type: "ziffr-widget", props: { template: "line", metricIds: [s.centre.id] } } } } }))));
    const got = (await gatherFlow(s.centre.id))!;
    expect(got.nodes).toHaveLength(FLOW_GATHERED);
    expect(got.truncated).toBe(true);
    expect(got.beyond).toBeGreaterThan(0);
  });

  it("finds widgets that draw a Metric without naming it", async () => {
    const s = await setup();
    const tag = randomUUID();
    await must(db().from("tags").insert({ id: tag, workspace_id: s.src.id, name: "t", name_index: tag }));
    await must(db().from("metric_tags").insert({ metric_id: s.centre.id, tag_id: tag, workspace_id: s.src.id }));
    const board = (name: string) => insert("dashboards", { name, owner_id: s.owner, workspace_id: s.src.id });
    const byTag = await board("By tag");
    const all = await board("All");
    await insert("widgets", { owner_id: s.owner, dashboard_id: byTag, workspace_id: s.src.id, template: "line", metric_ids: [], settings: { tagSource: { id: tag } } });
    await insert("widgets", { owner_id: s.owner, dashboard_id: all, workspace_id: s.src.id, template: "what-changed", metric_ids: [], settings: { metricSource: "all" } });
    const keys = (await gatherFlow(s.centre.id))!.nodes.map((n) => n.key);
    expect(keys).toEqual(expect.arrayContaining([`dashboard:${byTag}`, `dashboard:${all}`]));
  });
});

describe("a shape that draws without naming", () => {
  const layout = (shapes: Record<string, unknown>[]) => ({ document: { store: Object.fromEntries(shapes.map((props, i) => [`shape:${i}`, { type: "ziffr-widget", props }])) } });
  // "All", one layout deeper, with its settings as the JSON text a shape may keep.
  const all = { template: "what-changed", metricIds: [], settings: JSON.stringify({ metricSource: "all" }) };
  const nested = { template: "canvas", metricIds: [], settings: JSON.stringify({ canvas: layout([all]) }) };
  const board = async (s: Awaited<ReturnType<typeof setup>>) => {
    const id = await insert("dashboards", { name: "Nested", owner_id: s.owner, workspace_id: s.src.id });
    await insert("widgets", { owner_id: s.owner, dashboard_id: id, workspace_id: s.src.id, template: "canvas", metric_ids: [], settings: { canvas: layout([nested]) } });
    return id;
  };
  const slides = (s: Awaited<ReturnType<typeof setup>>) => insert("decks", { name: "Slides", owner_id: s.owner, workspace_id: s.src.id, document: layout([nested]).document });
  /** The lines into boxes of a kind from Metrics the person does not see. */
  const leaked = (flow: MetricFlow, kind: FlowNode["kind"]) => {
    const to = new Set(of(flow, kind).map((n) => n.id));
    const unseen = new Set(of(flow, "metric").filter((n) => n.unseen).map((n) => n.id));
    return flow.edges.filter((e) => unseen.has(e.from) && to.has(e.to));
  };

  it("is found in a widget's free layout and on a deck's slide", async () => {
    const s = await setup();
    const dashboard = await board(s);
    const deck = await slides(s);
    const got = (await gatherFlow(s.centre.id))!;
    for (const key of [`dashboard:${dashboard}`, `deck:${deck}`]) {
      expect(got.edges).toContainEqual([`metric:${s.centre.id}`, key]);
      expect(got.matched).toContain(`metric:${s.centre.id}>${key}`);
    }
  });

  it("finds a Goals widget that reads all Ratings on a slide", async () => {
    const s = await setup();
    const rating = await s.src.metric(s.owner, { name: "Goal", kind: "rating", unit: "", scale: [{ label: "No", value: 1 }, { label: "Yes", value: 2 }] });
    const deck = await insert("decks", { name: "Goals", owner_id: s.owner, workspace_id: s.src.id, document: layout([{ template: "goals-check-ins", metricIds: [], settings: { ratingSource: "all" } }]).document });
    expect((await gatherFlow(rating.id))!.edges).toContainEqual([`metric:${rating.id}`, `deck:${deck}`]);
  });

  it("joins a widget's free layout only to Metrics the person sees", async () => {
    const s = await setup();
    await board(s);
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    expect(leaked(flow, "dashboard")).toEqual([]);
    expect(of(await metricFlow(s.actor(s.owner, "owner"), s.centre.id), "dashboard").map((n) => n.name)).toContain("Nested");
  });

  it("joins a deck's slide only to Metrics the person sees", async () => {
    const s = await setup();
    await must(db().from("decks").delete().eq("id", s.deck));
    await slides(s);
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    expect(of(flow, "deck")).toHaveLength(1);
    expect(leaked(flow, "deck")).toEqual([]);
    const mine = await metricFlow(s.actor(s.owner, "owner"), s.centre.id);
    const from = mine.nodes.find((n) => n.name === "Secret forecast")!.id;
    expect(mine.edges).toContainEqual({ from, to: of(mine, "deck")[0].id });
  });
});

describe("metricFlow", () => {
  it("names everything to the Owner, with the Offer's target only", async () => {
    const s = await setup();
    const flow = await metricFlow(s.actor(s.owner, "owner"), s.centre.id);
    expect(of(flow, "metric").map((n) => n.name).sort()).toEqual(["Pipeline", "Secret forecast", "Secret further"]);
    expect(of(flow, "deck")[0]).toMatchObject({ name: "Secret deck", link: { id: s.deck }, column: 5 });
    expect(of(flow, "offer")[0]).toMatchObject({ name: "Company", workspaceName: "Company", elsewhere: true });
    const there = of(flow, "dashboard").find((n) => n.elsewhere)!;
    expect(there).toMatchObject({ unseen: true, workspaceName: "Company" });
    expect(there.name).toBeUndefined();
    expect(JSON.stringify(flow)).not.toContain("Secret company board");
    expect(JSON.stringify(flow)).not.toContain("Foreign board");
  });

  it("gives a Member nameless boxes for what they may not see, and keeps the lines joined", async () => {
    const s = await setup();
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    const text = JSON.stringify(flow);
    for (const secret of ["Secret", "Company", s.offer, s.target, s.calculated.slug, s.further.slug]) expect(text).not.toContain(secret);
    const unseen = flow.nodes.filter((n) => n.unseen);
    for (const n of unseen) expect(Object.keys(n).filter((k) => !["id", "kind", "column", "step", "count", "unseen", "elsewhere"].includes(k))).toEqual([]);
    expect(of(flow, "deck")).toEqual([expect.objectContaining({ unseen: true, count: 1 })]);
    expect(flow.nodes.map((n) => n.id).every((id) => /^n\d+$/.test(id))).toBe(true);
    const [first, second] = of(flow, "metric").filter((n) => n.column === 3).sort((a, b) => a.step! - b.step!);
    const centre = of(flow, "metric").find((n) => n.name === "Pipeline")!;
    expect(flow.edges).toEqual(expect.arrayContaining([{ from: centre.id, to: first.id }, { from: first.id, to: second.id }]));
  });

  it("lists what is left out past four steps, cut like the boxes", async () => {
    const s = await setup();
    let last = s.further.slug;
    const chain: { id: number; slug: string }[] = [];
    for (let i = 3; i <= 6; i++) { const m = await s.src.metric(s.owner, { name: `Deep secret ${i}`, formula: `{${last}} + 1` }); chain.push(m); last = m.slug; }
    const [, , five, six] = chain;
    await s.src.share(five.id, s.member);
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    expect(flow.more).toBe(2);
    expect(flow.left).toEqual([
      { id: "m1", kind: "metric", column: 3, step: 5, count: 1, name: "Deep secret 5", link: { id: five.id, slug: five.slug } },
      { id: "m2", kind: "metric", column: 3, count: 1, unseen: true },
    ]);
    expect(JSON.stringify(flow)).not.toContain(six.slug);
    expect((await metricFlow(s.actor(s.owner, "owner"), s.centre.id)).left.map((n) => n.name)).toEqual(["Deep secret 5", "Deep secret 6"]);
  });

  it("gives nothing to a Guest, a key, someone who does not see the Metric or another Workspace, and every refusal reads the same", async () => {
    const s = await setup();
    const outsider = await s.src.person("member");
    const owner = s.actor(s.owner, "owner");
    const attempts: [Actor, number][] = [
      [s.actor(s.guest, "guest"), s.centre.id],
      [s.actor(s.guest, "owner"), s.centre.id],
      [{ ...owner, viaKey: true }, s.centre.id],
      [s.actor(outsider, "member"), s.centre.id],
      [owner, 0],
      [owner, "1" as unknown as number],
      [{ ...owner, workspaceId: s.target }, s.centre.id],
    ];
    const messages = new Set<string>();
    for (const [a, id] of attempts) {
      const error = await metricFlow(a, id).then(() => null, (e: Error) => e);
      expect(error).toBeInstanceOf(Forbidden);
      messages.add(error!.message);
    }
    expect(messages.size).toBe(1);
  });
});

describe("where the numbers come from", () => {
  it("shows the ways values arrive, without naming what the person may not", async () => {
    const s = await setup();
    const asked = await s.src.person("member");
    await s.src.token(s.centre.id, asked);
    await must(db().from("observations").update({ imported: true }).eq("metric_id", s.centre.id));
    const feed = await s.src.person("member");
    await must(db().from("feeds").insert({ person_id: feed, workspace_id: s.src.id, name: "Secret feed" }));
    await s.src.token(s.centre.id, feed);
    const key = await insert("access_keys", { workspace_id: s.src.id, created_by: s.owner, name: "Sender key", prefix: randomUUID().slice(0, 12), secret_hash: "x", scopes: ["values:write"], expires_on: "2099-01-01" });
    await must(db().from("observations").insert({ metric_id: s.centre.id, period_start: "2026-02-01", value: 2, source: "api", access_key_id: key, workspace_id: s.src.id }));
    const flow = await metricFlow(s.actor(s.owner, "owner"), s.centre.id);
    expect(flow.nodes.filter((n) => n.column === 1).map((n) => [n.kind, n.name]).sort()).toEqual([["access-key", "Sender key"], ["asked", "People are asked"], ["feed", "Secret feed"], ["import", "Imported"]]);
    expect(of(flow, "asked")[0].note).toBe("No answer yet");
    expect(of(flow, "feed")[0].link).toEqual({ id: feed });
    const mine = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    expect(of(mine, "feed")[0].link).toBeUndefined();
  });

  it("gives each way a value came through its own box, and an imported value only the Import's", async () => {
    const s = await setup();
    const asked = await s.src.person("member");
    await s.src.token(s.centre.id, asked);
    await must(db().from("observations").delete().eq("metric_id", s.centre.id));
    const add = (period: string, row: Record<string, unknown>) => must(db().from("observations").insert({ metric_id: s.centre.id, period_start: period, value: 1, workspace_id: s.src.id, ...row }));
    await add("2025-01-01", { source: "web_form", imported: true });
    await add("2025-02-01", { source: "slack", imported: true });
    const column = async () => (await metricFlow(s.actor(s.owner, "owner"), s.centre.id)).nodes.filter((n) => n.column === 1).map((n) => [n.kind, n.name, n.assistant ?? false]).sort();
    expect(await column()).toEqual([["asked", "People are asked", false], ["import", "Imported", false]]);
    const client = `zc_${randomUUID().replaceAll("-", "").slice(0, 22)}`;
    await must(db().from("oauth_clients").insert({ id: client, name: "Claude", redirect_uris: ["http://localhost/cb"] }));
    const assistant = await insert("access_keys", { oauth_client_id: client, workspace_id: s.src.id, created_by: s.owner, name: "Claude", kind: "assistant", prefix: randomUUID().slice(0, 12), secret_hash: "x", scopes: ["values:write"], expires_on: "2099-01-01" });
    await add("2025-03-01", { source: "web_form" });
    await add("2025-04-01", { source: "mail" });
    await add("2025-05-01", { source: "api" });
    await add("2025-06-01", { source: "api", access_key_id: assistant });
    expect(await column()).toEqual([["access-key", "Claude", true], ["connection", "API", false], ["connection", "Mail", false], ["connection", "Web form", false], ["import", "Imported", false]]);
  });

  it("names an offered input and its Workspace to a member of the target, and nothing else of that Workspace", async () => {
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
    cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); });
    const s = await setup();
    const id = `t-${randomUUID()}`;
    await must(db().from("profiles").insert({ id, name: "Target owner", role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: s.target, user_id: id, role: "owner" }));
    cleanups.unshift(async () => { await db().from("profiles").delete().eq("id", id); });
    const total = await insert("metrics", { name: "Company total", slug: `total-${randomUUID().slice(0, 8)}`, owner_id: id, workspace_id: s.target, period: "month", description: "", unit: "", format: "number", submission_rule: "overwrite", polarity: "higher", formula: `{offered:${s.centre.id}} * 1`, uses_offered_inputs: true, offered_inputs: [{ metric: s.centre.id, offer: s.offer }] });
    const flow = await metricFlow({ personId: id, workspaceId: s.target, role: "owner" }, total);
    const input = flow.nodes.find((n) => n.column === 1)!;
    expect(input).toMatchObject({ kind: "metric", name: "Pipeline", workspaceName: "Source dept", elsewhere: true });
    expect(input.link).toBeUndefined();
    expect(JSON.stringify(flow)).not.toContain("Secret");
    // And seen from the source, the calculation over there is a nameless box two Workspaces never meet in.
    const down = await metricFlow(s.actor(s.owner, "owner"), s.centre.id);
    expect(down.nodes.find((n) => n.kind === "metric" && n.elsewhere)).toMatchObject({ unseen: true, column: 3, workspaceName: "Company" });
    expect(JSON.stringify(down)).not.toContain("Company total");
  });
});

describe("what is one person's own", () => {
  it("shows an Alert and the Analysis Canvas to their owner, and a hidden Metric as such", async () => {
    const s = await setup();
    await must(db().from("alerts").insert({ workspace_id: s.src.id, person_id: s.owner, metric_id: s.centre.id, kind: "below", level: "1" }));
    await must(db().from("analysis_canvas").insert({ workspace_id: s.src.id, user_id: s.owner, metric_id: s.centre.id }));
    await s.src.patchMetric(s.calculated.id, { hidden_from_lists: true });
    const mine = await metricFlow(s.actor(s.owner, "owner"), s.centre.id);
    expect(of(mine, "alert")[0].name).toBe("Your Alert");
    expect(of(mine, "analysis-canvas")).toHaveLength(1);
    expect(mine.nodes.find((n) => n.name === "Secret forecast")!.hidden).toBe(true);
    const theirs = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    expect(of(theirs, "alert")).toEqual([]);
    expect(of(theirs, "analysis-canvas")).toEqual([]);
  });

  it("shows a saved analysis in My Widgets to its owner alone, of every analysis kind", async () => {
    const s = await setup();
    await saveToPool(s.actor(s.owner, "owner"), { type: "spec", template: "forecast", metricIds: [s.centre.id] }, "My forecast");
    const keep = (template: string, over: Record<string, unknown> = {}) => insert("widgets", { owner_id: s.owner, workspace_id: s.src.id, dashboard_id: null, saved: true, template, metric_ids: [s.calculated.id], title: `Kept ${template}`, ...over });
    for (const template of ["correlation", "drivers", "matrix"]) await keep(template);
    await keep("analysis", { title: null, settings: { analysis: { entry: "x", slots: {}, settings: {} } } });
    // A saved chart is no analysis, and one kept elsewhere would say where an Offer went.
    await keep("line");
    await insert("widgets", { owner_id: s.owner, workspace_id: s.target, dashboard_id: null, saved: true, template: "forecast", metric_ids: [s.centre.id], title: "Kept there" });
    const saved = (f: MetricFlow) => [...f.nodes, ...f.left].filter((n) => n.kind === "analysis" && !n.link);
    const mine = await metricFlow(s.actor(s.owner, "owner"), s.centre.id);
    expect(saved(mine).map((n) => n.name).sort()).toEqual(["Kept correlation", "Kept drivers", "Kept matrix", "My forecast", "Saved analysis"]);
    expect(saved(mine).every((n) => n.column === 4 && !n.unseen && mine.edges.some((e) => e.to === n.id))).toBe(true);
    // Another person gets no box, no count and no line for them: only the pinned analysis on the Dashboard stays.
    const theirs = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    expect([...theirs.nodes, ...theirs.left].filter((n) => n.kind === "analysis").reduce((sum, n) => sum + n.count, 0)).toBe(1);
    expect(JSON.stringify(theirs)).not.toMatch(/Kept|My forecast/);
    const names = async (scopes: Scope[]) => {
      const { secret } = await createAccessKey(s.actor(s.owner, "owner"), { name: "Flow", scopes, expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
      const flow = await metricFlowWithKey((await actorForSecret(secret)) as KeyActor, s.centre.slug);
      return JSON.stringify(flow);
    };
    expect(await names(["metrics:read", "dashboards:read"])).toContain("My forecast");
    expect(await names(["metrics:read"])).not.toMatch(/Kept|My forecast/);
  });

  it("leaves out the reader's own Alerts in another Workspace", async () => {
    const s = await setup();
    await must(db().from("memberships").insert({ workspace_id: s.target, user_id: s.member, role: "member" }));
    await must(db().from("alerts").insert({ workspace_id: s.target, person_id: s.member, metric_id: s.centre.id, source_workspace_id: s.src.id, kind: "below", level: "1" }));
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    expect([...of(flow, "alert"), ...flow.left.filter((n) => n.kind === "alert")]).toEqual([]);
  });

  it("leaves another person's Alerts out of every view, with no box, line or count", async () => {
    const s = await setup();
    const member = s.actor(s.member, "member");
    const all: Scope[] = ["metrics:read", "dashboards:read", "decks:read", "alerts:write"];
    const program = (await actorForSecret((await createAccessKey(member, { name: "Program", scopes: all, expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) })).secret)) as KeyActor;
    const bare = (await actorForSecret((await createAccessKey(member, { name: "Bare", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) })).secret)) as KeyActor;
    const views = async () => [await metricFlow(member, s.centre.id), await metricFlowWithKey(program, s.centre.slug), await metricFlowWithKey(bare, s.centre.slug)];
    const size = (f: MetricFlow) => [f.nodes.map((n) => [n.kind, n.column, n.count].join()).sort(), f.edges.length, f.more, f.left.length];
    const before = (await views()).map(size);
    await must(db().from("alerts").insert({ workspace_id: s.src.id, person_id: s.owner, metric_id: s.centre.id, kind: "below", level: "1" }));
    await must(db().from("alerts").insert({ workspace_id: s.target, person_id: s.owner, metric_id: s.centre.id, source_workspace_id: s.src.id, kind: "below", level: "1" }));
    const after = await views();
    expect(after.map(size)).toEqual(before);
    for (const flow of after) expect([...of(flow, "alert"), ...flow.left.filter((n) => n.kind === "alert")]).toEqual([]);
    expect((await gatherFlow(s.centre.id, s.member))!.nodes.filter((n) => n.kind === "alert")).toEqual([]);
  });
});

describe("what a cut must not give away", () => {
  const shape = (f: MetricFlow) => [f.nodes.map((n) => [n.kind, n.column, n.count, Boolean(n.unseen)].join()).sort(), f.edges.length];
  const board = (s: Awaited<ReturnType<typeof setup>>, workspace: string, name: string) => insert("dashboards", { name, owner_id: s.owner, workspace_id: workspace });

  it("does not open a hidden Metric to a Workspace Owner who does not see it", async () => {
    const s = await setup();
    const theirs = await s.src.metric(s.member, { name: "Hidden draft", formula: `{${s.centre.slug}} * 3`, hidden_from_lists: true });
    const owner = s.actor(s.owner, "owner");
    await expect(metricFlow(owner, theirs.id)).rejects.toBeInstanceOf(Forbidden);
    expect(JSON.stringify(await metricFlow(owner, s.centre.id))).not.toContain("Hidden draft");
  });

  it("leaves out a widget by Tag that draws only Metrics the person does not see", async () => {
    const s = await setup();
    const member = s.actor(s.member, "member");
    const before = shape(await metricFlow(member, s.centre.id));
    const tag = randomUUID();
    await must(db().from("tags").insert({ id: tag, workspace_id: s.src.id, name: "t", name_index: tag }));
    await must(db().from("metric_tags").insert({ metric_id: s.calculated.id, tag_id: tag, workspace_id: s.src.id }));
    await insert("widgets", { owner_id: s.owner, dashboard_id: await board(s, s.src.id, "By tag"), workspace_id: s.src.id, template: "line", metric_ids: [], settings: { tagSource: { id: tag } } });
    expect(shape(await metricFlow(member, s.centre.id))).toEqual(before);
    expect(of(await metricFlow(s.actor(s.owner, "owner"), s.centre.id), "dashboard").map((n) => n.name)).toContain("By tag");
  });

  it("joins an \"all\" widget only to the Metrics the person sees", async () => {
    const s = await setup();
    await insert("widgets", { owner_id: s.owner, dashboard_id: await board(s, s.src.id, "All"), workspace_id: s.src.id, template: "what-changed", metric_ids: [], settings: { metricSource: "all" } });
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    const kind = new Map(flow.nodes.map((n) => [n.id, n.kind]));
    const unseen = new Set(flow.nodes.filter((n) => n.unseen && n.kind === "metric").map((n) => n.id));
    expect(flow.edges.filter((e) => unseen.has(e.from) && kind.get(e.to) !== "metric")).toEqual([]);
  });

  it("names a target only on what is reached through an Offer the person is told about", async () => {
    const s = await setup();
    await s.src.patchMetric(s.calculated.id, { owner_id: s.member });
    await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.target, metric_id: s.calculated.id, created_by: s.member }));
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    const from = (name: string) => flow.nodes.find((n) => n.name === name)!.id;
    const to = (id: string) => flow.edges.filter((e) => e.from === id).map((e) => flow.nodes.find((n) => n.id === e.to)!);
    const away = (name: string) => to(from(name)).filter((n) => n.elsewhere);
    // The centre's own Offer is not this person's to know: neither its box nor what is reached through it says where.
    expect(away("Pipeline").length).toBeGreaterThan(0);
    for (const n of away("Pipeline")) expect(n.workspaceName).toBeUndefined();
    expect(away("Secret forecast")).toEqual([expect.objectContaining({ kind: "offer", name: "Company", workspaceName: "Company" })]);
  });

  it("splits a grey box fed by an Offer the person is told about and by one they are not", async () => {
    const s = await setup();
    await s.src.patchMetric(s.calculated.id, { owner_id: s.member });
    await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.target, metric_id: s.calculated.id, created_by: s.member }));
    // The company board draws the centre (an Offer not this person's to know) and the calculated Metric (their own Offer).
    await must(db().from("widgets").update({ metric_ids: [s.centre.id, s.calculated.id] }).eq("dashboard_id", s.targetDashboard));
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    const from = flow.nodes.find((n) => n.name === "Secret forecast")!.id;
    const centre = flow.nodes.find((n) => n.name === "Pipeline")!.id;
    const fedBy = (id: string) => of(flow, "dashboard").filter((n) => n.elsewhere && flow.edges.some((e) => e.from === id && e.to === n.id));
    expect(fedBy(from)).toEqual([expect.objectContaining({ unseen: true, count: 1, workspaceName: "Company" })]);
    expect(fedBy(centre)).toEqual([expect.objectContaining({ unseen: true, count: 1 })]);
    expect(fedBy(centre)[0].workspaceName).toBeUndefined();
    expect(fedBy(centre)[0].id).not.toBe(fedBy(from)[0].id);
  });

  it("keeps the two halves apart in everything a split box feeds", async () => {
    const s = await setup();
    await s.src.patchMetric(s.calculated.id, { owner_id: s.member });
    const told = ((await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.target, metric_id: s.calculated.id, created_by: s.member }).select("id").single())) as { id: string }).id;
    const id = `t-${randomUUID()}`;
    await must(db().from("profiles").insert({ id, name: "Target owner", role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: s.target, user_id: id, role: "owner" }));
    cleanups.unshift(async () => { await db().from("profiles").delete().eq("id", id); });
    const metric = (slug: string, formula: string, over: Record<string, unknown> = {}) => insert("metrics", { name: "There", slug, owner_id: id, workspace_id: s.target, period: "month", description: "", unit: "", format: "number", submission_rule: "overwrite", polarity: "higher", formula, ...over });
    const slug = `both-${randomUUID().slice(0, 8)}`;
    const both = await metric(slug, `{offered:${s.centre.id}} + {offered:${s.calculated.id}}`, { uses_offered_inputs: true, offered_inputs: [{ metric: s.centre.id, offer: s.offer }, { metric: s.calculated.id, offer: told }] });
    const next = await metric(`next-${randomUUID().slice(0, 8)}`, `{${slug}} + 1`);
    await insert("widgets", { owner_id: id, dashboard_id: s.targetDashboard, workspace_id: s.target, template: "line", metric_ids: [both] });
    expect(next).toBeGreaterThan(0);
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    const box = new Map(flow.nodes.map((n) => [n.id, n]));
    const reached = (start: string) => {
      const got = new Set([start]);
      for (let size = 0; size !== got.size; ) { size = got.size; for (const e of flow.edges) if (got.has(e.from)) got.add(e.to); }
      return [...got].map((i) => box.get(i)!).filter((n) => n.elsewhere);
    };
    const named = flow.nodes.find((n) => n.name === "Secret forecast")!.id;
    // Everything over there that is named "Company" is reached only from the told Metric, and the rest of it names nothing.
    const toldHalf = reached(named).filter((n) => n.workspaceName === "Company");
    expect(toldHalf.map((n) => n.kind)).toEqual(expect.arrayContaining(["offer", "metric", "dashboard"]));
    const all = flow.nodes.filter((n) => n.elsewhere);
    const incoming = (n: FlowNode) => flow.edges.filter((e) => e.to === n.id).map((e) => box.get(e.from)!);
    for (const n of all) {
      const sources = incoming(n).filter((a) => a.elsewhere);
      expect(sources.every((a) => a.workspaceName === n.workspaceName)).toBe(true);
    }
    const centre = flow.nodes.find((n) => n.name === "Pipeline")!.id;
    for (const n of all) expect(incoming(n).some((a) => a.id === centre) && incoming(n).some((a) => a.id === named)).toBe(false);
    expect(flow.edges.filter((e) => e.from === centre && box.get(e.to)!.elsewhere).every((e) => box.get(e.to)!.workspaceName === undefined)).toBe(true);
  });

  /** An Offer of an existing Metric, and Metrics in the Workspaces it is offered to, each owned by an Owner made there. */
  const offered = async (s: Awaited<ReturnType<typeof setup>>, from: string, to: string, metric: number, by: string) =>
    ((await must(db().from("offers").insert({ source_workspace_id: from, target_workspace_id: to, metric_id: metric, created_by: by }).select("id").single())) as { id: string }).id;
  const ownerOf = async (workspace: string) => {
    const id = `t-${randomUUID()}`;
    await must(db().from("profiles").insert({ id, name: "Owner there", role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: workspace, user_id: id, role: "owner" }));
    cleanups.unshift(async () => { await db().from("profiles").delete().eq("id", id); });
    return id;
  };
  const made = async (workspace: string, owner: string, inputs: ({ slug: string } | { id: number; offer: string })[]) => {
    const slug = `there-${randomUUID().slice(0, 8)}`;
    const from = inputs.flatMap((i) => ("offer" in i ? [{ metric: i.id, offer: i.offer }] : []));
    const id = await insert("metrics", { name: "There", slug, owner_id: owner, workspace_id: workspace, period: "month", description: "", unit: "", format: "number", submission_rule: "overwrite", polarity: "higher", formula: inputs.map((i) => ("offer" in i ? `{offered:${i.id}}` : `{${i.slug}}`)).join(" + "), ...(from.length ? { uses_offered_inputs: true, offered_inputs: from } : {}) });
    return { id, slug };
  };
  /** The centre's Offer is not the Member's to know; the Offer of `calculated`, which they own, is. A Company Metric reads both. */
  const joined = async (s: Awaited<ReturnType<typeof setup>>) => {
    await s.src.patchMetric(s.calculated.id, { owner_id: s.member });
    const told = await offered(s, s.src.id, s.target, s.calculated.id, s.member);
    const there = await ownerOf(s.target);
    const both = await made(s.target, there, [{ id: s.centre.id, offer: s.offer }, { id: s.calculated.id, offer: told }]);
    return { told, there, both };
  };
  /** The nameless boxes fed, however far on, by the box of this name. */
  const fedFrom = (flow: MetricFlow, name: string) => {
    const got = new Set([flow.nodes.find((n) => n.name === name)!.id]);
    for (let size = 0; size !== got.size; ) { size = got.size; for (const e of flow.edges) if (got.has(e.from)) got.add(e.to); }
    return flow.nodes.filter((n) => n.unseen && got.has(n.id));
  };
  /** Nameless Metric boxes that a told way in (from `calculated`) and an untold way in (straight from the centre) both reach. */
  const mixed = (flow: MetricFlow) => {
    const told = new Set(fedFrom(flow, "Secret forecast").map((n) => n.id));
    const centre = flow.nodes.find((n) => n.name === "Pipeline")!.id;
    const calculated = flow.nodes.find((n) => n.name === "Secret forecast")!.id;
    const untold = new Set(flow.edges.filter((e) => e.from === centre && e.to !== calculated).map((e) => e.to));
    for (let size = -1; size !== untold.size; ) { size = untold.size; for (const e of flow.edges) if (untold.has(e.from)) untold.add(e.to); }
    return flow.nodes.filter((n) => n.unseen && n.elsewhere !== undefined && told.has(n.id) && untold.has(n.id));
  };

  it("keeps the two apart across a later Offer to a third Workspace", async () => {
    const s = await setup();
    const { there, both } = await joined(s);
    const third = randomUUID();
    await must(db().from("workspaces").insert({ id: third, name: "Group", organisation_id: await organisationIdOf(s.src.id), accepts_offers: true }));
    cleanups.push(async () => { forgetWorkspaceKey(third); await db().from("workspaces").delete().eq("id", third); });
    const onward = await offered(s, s.target, third, both.id, there);
    const owner = await ownerOf(third);
    await made(third, owner, [{ id: both.id, offer: onward }]);
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    expect(mixed(flow)).toEqual([]);
    // Two halves over there, and two over in the third, none of the third named.
    expect(fedFrom(flow, "Secret forecast").filter((n) => n.kind === "metric" && n.elsewhere && n.step! > 2 && !n.workspaceName)).toHaveLength(1);
    expect(JSON.stringify(flow)).not.toContain("Group");
  });

  it("keeps the two apart when offered back to the Workspace it came from", async () => {
    const s = await setup();
    const { there, both } = await joined(s);
    await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", s.src.id));
    const back = await offered(s, s.target, s.src.id, both.id, there);
    await made(s.src.id, s.owner, [{ id: both.id, offer: back }]);
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    const own = of(flow, "metric").filter((n) => n.unseen && !n.elsewhere && n.step! > 1);
    const centre = flow.nodes.find((n) => n.name === "Pipeline")!.id;
    const forecast = flow.nodes.find((n) => n.name === "Secret forecast")!.id;
    const roots = (id: string): string[] => (id === centre || id === forecast ? [id] : flow.edges.filter((e) => e.to === id).flatMap((e) => roots(e.from)));
    // `further` is one of them; what reads the offered number back is there by the told way alone.
    expect(own.filter((n) => n.step! >= 2).length).toBeGreaterThan(1);
    for (const n of own) expect(roots(n.id)).toEqual([forecast]);
  });

  it("lists a half that lands past four steps as left out, with what only it feeds", async () => {
    const s = await setup();
    // centre -> calculated -> further, and only further's Offer is the Member's to know.
    await s.src.patchMetric(s.further.id, { owner_id: s.member });
    const told = await offered(s, s.src.id, s.target, s.further.id, s.member);
    const there = await ownerOf(s.target);
    const first = await made(s.target, there, [{ id: s.centre.id, offer: s.offer }, { id: s.further.id, offer: told }]);
    const second = await made(s.target, there, [{ slug: first.slug }]);
    const third = await made(s.target, there, [{ slug: second.slug }]);
    await insert("widgets", { owner_id: there, dashboard_id: s.targetDashboard, workspace_id: s.target, template: "line", metric_ids: [third.id] });
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    for (const n of flow.nodes) expect(n.step ?? 0).toBeLessThanOrEqual(FLOW_STEPS);
    // Only the Metric, and with no Workspace: the Dashboard it feeds would say there is a shorter way there.
    expect(flow.left.map((n) => [n.kind, n.count, n.workspaceName])).toEqual([["metric", 1, undefined]]);
    expect(flow.more).toBe(1);
  });

  it("names a box by the lines drawn into it, whatever a Tag widget beside them matches", async () => {
    const s = await setup();
    const { there, both } = await joined(s);
    const board = await insert("dashboards", { name: "There board", owner_id: there, workspace_id: s.target });
    const widget = (over: Record<string, unknown>) => insert("widgets", { owner_id: there, dashboard_id: board, workspace_id: s.target, template: "line", ...over });
    await widget({ metric_ids: [s.calculated.id] });
    const tag = randomUUID();
    await must(db().from("tags").insert({ id: tag, workspace_id: s.target, name: "t", name_index: tag }));
    await must(db().from("metric_tags").insert({ metric_id: both.id, tag_id: tag, workspace_id: s.target }));
    await widget({ metric_ids: [], settings: { tagSource: { id: tag } } });
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    const from = flow.nodes.find((n) => n.name === "Secret forecast")!.id;
    const boards = of(flow, "dashboard").filter((n) => flow.edges.some((e) => e.from === from && e.to === n.id));
    expect(boards).toEqual([expect.objectContaining({ unseen: true, count: 1, workspaceName: "Company" })]);
  });

  /** The centre read in Company as `middle` (an Offer not the Member's to know) and offered back to where `x` reads it. */
  const roundTrip = async (s: Awaited<ReturnType<typeof setup>>, alsoReads: { slug: string }[] = []) => {
    const there = await ownerOf(s.target);
    const middle = await made(s.target, there, [{ id: s.centre.id, offer: s.offer }]);
    await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", s.src.id));
    const back = await offered(s, s.target, s.src.id, middle.id, there);
    const x = await made(s.src.id, s.owner, [{ id: middle.id, offer: back }, ...alsoReads]);
    await s.src.patchMetric(x.id, { name: "Read back" });
    await s.src.share(x.id, s.member);
    return { there, middle, back, x };
  };
  /** A chain of `length` calculated Metrics over the centre, each reading the one before; the last one. */
  const chain = async (s: Awaited<ReturnType<typeof setup>>, length: number) => {
    let last = s.centre.slug;
    for (let i = 0; i < length; i++) last = (await s.src.metric(s.owner, { formula: `{${last}} + 1` })).slug;
    return { slug: last };
  };

  it.each([[2, 3], [FLOW_STEPS, FLOW_STEPS + 1]])("counts the steps up by the ways it may show (%i calculated Metrics between)", async (between, step) => {
    const s = await setup();
    // Two steps through Company, by an Offer the Member is not told of; `between` + 1 steps inside this Workspace.
    const { x } = await roundTrip(s, [await chain(s, between)]);
    const flow = await metricFlow(s.actor(s.member, "member"), x.id);
    const source = [...flow.nodes, ...flow.left].find((n) => n.name === "Pipeline")!;
    if (step <= FLOW_STEPS) {
      expect(source).toMatchObject({ id: expect.stringMatching(/^n/), step });
      expect(flow.left).toEqual([]);
    } else {
      expect(flow.left.map((n) => n.name)).toEqual(["Pipeline"]);
      expect(flow.nodes.map((n) => n.name)).not.toContain("Pipeline");
      expect(flow.more).toBe(1);
    }
    const over = new Set(flow.nodes.filter((n) => n.elsewhere).map((n) => n.id));
    expect(flow.edges.filter((e) => over.has(e.to))).toEqual([]);
  });

  const inputsOf = (flow: MetricFlow) => new Set(of(flow, "metric").filter((n) => n.column === 1).map((n) => n.id));

  it("draws no line from the Metric into one it reads, when the two go round in a circle", async () => {
    const s = await setup();
    // Company's Metric reads the centre by an Offer not the Member's to know, and the centre reads it back by one they are told of.
    await must(db().from("memberships").insert({ workspace_id: s.target, user_id: s.member, role: "member" }));
    const middle = await made(s.target, s.member, [{ id: s.centre.id, offer: s.offer }]);
    await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", s.src.id));
    const back = await offered(s, s.target, s.src.id, middle.id, s.member);
    await s.src.patchMetric(s.centre.id, { formula: `{offered:${middle.id}}`, uses_offered_inputs: true, offered_inputs: [{ metric: middle.id, offer: back }] });
    // What else uses Company's Metric: a Dashboard, the Member's Alert and a Metric calculated from it.
    const board = await insert("dashboards", { name: "Circle board", owner_id: s.member, workspace_id: s.src.id });
    await insert("widgets", { owner_id: s.owner, dashboard_id: board, workspace_id: s.src.id, template: "line", metric_ids: [middle.id] });
    await insert("alerts", { workspace_id: s.src.id, person_id: s.member, metric_id: middle.id, source_workspace_id: s.target, kind: "below", level: "1" });
    await made(s.target, s.member, [{ slug: middle.slug }]);
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    expect([...flow.nodes, ...flow.left].map((n) => n.name)).not.toContain("Circle board");
    expect(of(flow, "alert")).toEqual([]);
    expect(of(flow, "metric").filter((n) => n.column === 3 && flow.edges.some((e) => inputsOf(flow).has(e.from) && e.to === n.id))).toEqual([]);
    expect(flow.edges.filter((e) => inputsOf(flow).has(e.from) && e.to !== flow.nodes.find((n) => n.name === "Pipeline")!.id)).toEqual([]);
    expect(flow.more).toBe(0);
    const centre = flow.nodes.find((n) => n.name === "Pipeline")!.id;
    const inputs = new Set(of(flow, "metric").filter((n) => n.column === 1).map((n) => n.id));
    expect(inputs.size).toBe(1);
    expect(flow.edges.filter((e) => e.to === centre && inputs.has(e.from))).toHaveLength(1);
    expect(flow.edges.filter((e) => e.from === centre && inputs.has(e.to))).toEqual([]);
  });

  it("draws no way down that leaves this Workspace by an Offer not told back into it", async () => {
    const s = await setup();
    const { middle, x } = await roundTrip(s);
    const reader = await made(s.src.id, s.owner, [{ slug: x.slug }]);
    await s.src.share(reader.id, s.member);
    await insert("alerts", { workspace_id: s.src.id, person_id: s.member, metric_id: middle.id, source_workspace_id: s.target, kind: "below", level: "1" });
    await insert("widgets", { owner_id: s.owner, dashboard_id: s.dashboard, workspace_id: s.src.id, template: "line", metric_ids: [middle.id], title: "Back again" });
    const only = await insert("dashboards", { name: "Only back", owner_id: s.owner, workspace_id: s.src.id });
    await insert("widgets", { owner_id: s.owner, dashboard_id: only, workspace_id: s.src.id, template: "line", metric_ids: [x.id] });
    await s.src.share(s.centre.id, s.owner);

    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    const everything = [...flow.nodes, ...flow.left];
    expect(everything.map((n) => n.name)).not.toContain("Read back");
    expect(of(flow, "alert")).toEqual([]);
    // Company's Metric is still drawn; nothing from over there comes back.
    const box = new Map(flow.nodes.map((n) => [n.id, n]));
    expect(of(flow, "metric").some((n) => n.elsewhere)).toBe(true);
    expect(flow.edges.filter((e) => box.get(e.from)!.elsewhere && !box.get(e.to)!.elsewhere)).toEqual([]);
    // This Workspace's own Metrics are the centre and the two calculated from it; `x`, its reader and their Dashboard are not counted.
    expect(of(flow, "metric").filter((n) => !n.elsewhere)).toHaveLength(3);
    expect(everything.filter((n) => n.kind === "dashboard" && !n.elsewhere).reduce((sum, n) => sum + n.count, 0)).toBe(1);
    expect(flow.more).toBe(0);
    // The Owner is told of the Offer and sees the whole way.
    const owned = await metricFlow(s.actor(s.owner, "owner"), s.centre.id);
    expect(of(owned, "metric").map((n) => n.name)).toContain("Read back");
    expect(of(owned, "dashboard").find((n) => n.name === "Secret board")!.widgets).toHaveLength(3);
    expect(of(owned, "dashboard").map((n) => n.name)).toContain("Only back");
  });

  it("names only the widgets of a Dashboard that draw it by a way shown", async () => {
    const s = await setup();
    const { middle } = await roundTrip(s);
    await s.src.share(s.centre.id, s.owner);
    await insert("widgets", { owner_id: s.owner, dashboard_id: s.dashboard, workspace_id: s.src.id, template: "line", metric_ids: [middle.id], title: "Back again" });
    await must(db().from("dashboards").update({ owner_id: s.member }).eq("id", s.dashboard));
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    const board = of(flow, "dashboard").find((n) => !n.elsewhere)!;
    expect(board.name).toBe("Secret board");
    expect(board.widgets).toHaveLength(2);
  });

  it.each([[2, 3], [FLOW_STEPS, FLOW_STEPS + 1]])("counts the steps down by the ways it may show (%i calculated Metrics between)", async (between, step) => {
    const s = await setup();
    const { x } = await roundTrip(s, [await chain(s, between)]);
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    const found = [...flow.nodes, ...flow.left].find((n) => n.name === "Read back")!;
    expect(x.id).toBeGreaterThan(0);
    if (step <= FLOW_STEPS) expect(found).toMatchObject({ id: expect.stringMatching(/^n/), step });
    else expect(found.id).toMatch(/^m/);
  });

  it("draws no line up from this Workspace into an Offer the person is not told about", async () => {
    const s = await setup();
    // Company reads the centre and offers the result back, where X reads it.
    const there = await ownerOf(s.target);
    const middle = await made(s.target, there, [{ id: s.centre.id, offer: s.offer }]);
    await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", s.src.id));
    const back = await offered(s, s.target, s.src.id, middle.id, there);
    const x = await made(s.src.id, s.owner, [{ id: middle.id, offer: back }]);
    await s.src.share(x.id, s.member);
    const flow = await metricFlow(s.actor(s.member, "member"), x.id);
    expect(of(flow, "metric")).toHaveLength(2);
    expect(JSON.stringify(flow)).not.toContain("Pipeline");
    // The Owner is told of the Offer, and the centre's own chart still shows what reads it.
    const owned = await metricFlow(s.actor(s.owner, "owner"), x.id);
    expect(of(owned, "metric").map((n) => n.name)).toContain("Pipeline");
    const down = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    const centre = down.nodes.find((n) => n.name === "Pipeline")!.id;
    expect(down.edges.some((e) => e.from === centre && down.nodes.some((n) => n.id === e.to && n.kind === "metric" && n.elsewhere))).toBe(true);
  });

  it("counts a split box once where its copies are merged again", async () => {
    const s = await setup();
    const { there, both } = await joined(s);
    await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", s.src.id));
    const back = await offered(s, s.target, s.src.id, both.id, there);
    // A Metric the Member sees, reached by both ways in, on a Dashboard they do not see.
    const x = await made(s.src.id, s.owner, [{ id: both.id, offer: back }]);
    await s.src.patchMetric(x.id, { name: "Read back" });
    await s.src.share(x.id, s.member);
    const board = await insert("dashboards", { name: "Own board", owner_id: s.owner, workspace_id: s.src.id });
    await insert("widgets", { owner_id: s.owner, dashboard_id: board, workspace_id: s.src.id, template: "line", metric_ids: [x.id] });
    const flow = await metricFlow(s.actor(s.member, "member"), s.centre.id);
    const from = flow.nodes.find((n) => n.name === "Read back")!.id;
    const boards = of(flow, "dashboard").filter((n) => flow.edges.some((e) => e.from === from && e.to === n.id));
    expect(boards).toEqual([expect.objectContaining({ unseen: true, count: 1 })]);
  });

  it("does not show an Offer nobody stands behind any more, and writes nothing", async () => {
    const s = await setup();
    await must(db().from("offers").delete().eq("id", s.offer));
    await insert("offers", { source_workspace_id: s.src.id, target_workspace_id: s.target, metric_id: s.centre.id, created_by: s.guest });
    const flow = await metricFlow(s.actor(s.owner, "owner"), s.centre.id);
    expect(of(flow, "offer")).toEqual([]);
    expect(flow.nodes.some((n) => n.elsewhere)).toBe(false);
    expect(await must(db().from("offers").select("withdrawn_at").eq("source_workspace_id", s.src.id).single())).toEqual({ withdrawn_at: null });
  });

  it("holds back a person who asks without end", async () => {
    const s = await setup();
    const member = s.actor(s.member, "member");
    for (let i = 0; i < FLOW_PER_MINUTE; i++) await metricFlow(member, 0).catch(() => null);
    await expect(metricFlow(member, s.centre.id)).rejects.toBeInstanceOf(Refused);
  });
});

describe("the limits", () => {
  const box = (key: string, over: Partial<CutNode> = {}): CutNode => ({ key, kind: "deck", column: 5, count: 1, ...over });

  it("puts unseen boxes with the same lines into one with a count", () => {
    const got = collapseUnseen(
      [box("m", { column: 2, kind: "metric" }), box("a", { unseen: true }), box("b", { unseen: true }), box("c", { unseen: true }), box("d")],
      [["m", "a"], ["m", "b"], ["m", "d"]],
    );
    expect(got.nodes.map((n) => [n.key, n.count])).toEqual([["m", 1], ["a", 2], ["c", 1], ["d", 1]]);
    expect(got.edges).toEqual([["m", "a"], ["m", "d"]]);
  });

  it("counts a half and a merged box holding its other half once", () => {
    const seen = collapseUnseen(
      [box("p", { name: "P" }), box("q", { name: "Q" }), box("a#t", { unseen: true, of: "a" }), box("b", { unseen: true }), box("a#u", { unseen: true, of: "a" })],
      [["p", "a#t"], ["p", "b"], ["q", "a#u"]],
    );
    // The other half is listed after the merged box.
    const half = seen.nodes.filter((n) => n.key === "a#u");
    expect(boundFlow(seen.nodes.filter((n) => n.key !== "a#u"), seen.edges, half, 2).left.map((n) => Object.keys(n).concat(String(n.count)))).toEqual([["id", "kind", "column", "count", "unseen", "2"]]);
  });

  it("orders unseen boxes by kind and count, after the named ones", () => {
    const got = boundFlow([box("u2", { unseen: true, count: 2 }), box("uo", { unseen: true, kind: "offer" }), box("u1", { unseen: true }), box("n", { name: "Named" })], [], []);
    expect(got.nodes.map((n) => [n.name ?? n.kind, n.count])).toEqual([["Named", 1], ["deck", 1], ["deck", 2], ["offer", 1]]);
  });

  it("lists what is left out by name, then unseen ones added up, under made-up ids", () => {
    const got = boundFlow(
      [box("centre", { column: 2, kind: "metric" })],
      [],
      [box("9", { unseen: true, step: 5 }), box("8", { name: "Zeta" }), box("7", { unseen: true, step: 6 }), box("6", { name: "Alpha" })],
    );
    expect(got.more).toBe(4);
    expect(got.left).toEqual([
      { id: "m1", column: 5, kind: "deck", count: 1, name: "Alpha" },
      { id: "m2", column: 5, kind: "deck", count: 1, name: "Zeta" },
      { id: "m3", column: 5, kind: "deck", count: 2, unseen: true },
    ]);
  });

  it("holds 200 boxes, nearest first, and says how many more there are", () => {
    const many = [...Array.from({ length: 236 }, (_, i) => box(`d${i}`)), box("m", { column: 2, kind: "metric" })];
    const got = boundFlow(many, many.map((n) => ["m", n.key] as [string, string]), []);
    expect(got.nodes).toHaveLength(200);
    expect(got.nodes[0].kind).toBe("metric");
    expect(got.more).toBe(37);
    expect(got.left).toHaveLength(37);
    expect(got.left.every((n) => n.kind === "deck" && n.count === 1)).toBe(true);
    expect(got.edges.every((e) => got.nodes.some((n) => n.id === e.to))).toBe(true);
  });
});

describe("the structure view for an Organisation Admin", () => {
  /** A real sign-in behind a person, and an Organisation Admin row for them. */
  async function admin(s: Awaited<ReturnType<typeof setup>>, personId: string, organisationOf: string) {
    const email = `flow-${randomUUID().slice(0, 8)}@example.test`;
    const password = `pw-${randomUUID()}`;
    const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
    cleanups.unshift(async () => { await db().auth.admin.deleteUser(data.user!.id); });
    await must(db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", personId));
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    const organisationId = await organisationIdOf(organisationOf);
    await must(db().from("organisation_admins").insert({ organisation_id: organisationId, person_id: personId }));
    cleanups.push(async () => { await db().from("organisation_admins").delete().eq("organisation_id", organisationId).eq("person_id", personId); });
    return organisationId;
  }
  const now = () => ({ sessionStartedAt: new Date() });
  /** The two Workspaces in Organisations of their own, so who administers what is only what the test says. */
  async function apart() {
    const make = async (name: string) => ((await must(db().from("organisations").insert({ name }).select("id").single())) as { id: string }).id;
    return setup({ src: await make("Ours"), other: await make("Theirs") });
  }

  it("draws every box by kind, Workspace and count, names nothing, and writes the look in the Organisation Log", async () => {
    const s = await apart();
    const organisationId = await admin(s, s.owner, s.src.id);
    const actor = s.actor(s.owner, "owner");
    expect(await mayAskStructure(actor, s.centre.id)).toBe(true);
    const flow = await metricFlowStructure(actor, s.centre.id, now());
    const all = [...flow.nodes, ...flow.left];
    expect(all.every((n) => n.unseen && !n.name && !n.link && !n.widgets && n.count > 0)).toBe(true);
    expect(new Set(all.map((n) => n.workspaceName))).toEqual(new Set(["Source dept", "Company"]));
    expect(all.map((n) => n.kind)).toEqual(expect.arrayContaining(["metric", "dashboard", "deck", "offer"]));
    const text = JSON.stringify(flow);
    for (const secret of ["Secret", "Pipeline", "Foreign", s.centre.slug, s.offer, s.target]) expect(text).not.toContain(secret);
    const log = await must(db().from("organisation_log").select("kind, actor_id").eq("organisation_id", organisationId));
    expect(log).toEqual([{ kind: "Where used structure viewed", actor_id: s.owner }]);
  });

  it("counts no other person's Alerts, only the Admin's own", async () => {
    const s = await apart();
    await admin(s, s.owner, s.src.id);
    const alerts = async () => { const f = await metricFlowStructure(s.actor(s.owner, "owner"), s.centre.id, now()); return [...f.nodes, ...f.left].filter((n) => n.kind === "alert").reduce((sum, n) => sum + n.count, 0); };
    const add = (person: string) => must(db().from("alerts").insert({ workspace_id: s.src.id, person_id: person, metric_id: s.centre.id, kind: "below", level: "1" }));
    await add(s.member);
    expect(await alerts()).toBe(0);
    await add(s.owner);
    expect(await alerts()).toBe(1);
  });

  it("needs a sign-in from the last 10 minutes, and writes nothing without one", async () => {
    const s = await apart();
    const organisationId = await admin(s, s.owner, s.src.id);
    const actor = s.actor(s.owner, "owner");
    for (const sessionStartedAt of [null, new Date(Date.now() - 11 * 60_000)]) await expect(metricFlowStructure(actor, s.centre.id, { sessionStartedAt })).rejects.toBeInstanceOf(Refused);
    expect(await must(db().from("organisation_log").select("id").eq("organisation_id", organisationId))).toEqual([]);
  });

  it("refuses everyone who is not an admin of the Metric's Organisation, with one answer", async () => {
    const s = await apart();
    await admin(s, s.stranger, s.foreignWorkspace);
    const attempts: [Actor, number][] = [
      [s.actor(s.owner, "owner"), s.centre.id],
      [s.actor(s.member, "member"), s.centre.id],
      [s.actor(s.guest, "guest"), s.centre.id],
      [{ personId: s.stranger, workspaceId: s.foreignWorkspace, role: "owner" }, s.centre.id],
      [s.actor(s.owner, "owner"), 2_000_000_000],
    ];
    const messages = new Set<string>();
    for (const [a, id] of attempts) {
      expect(await mayAskStructure(a, id)).toBe(false);
      const error = await metricFlowStructure(a, id, now()).then(() => null, (e: Error) => e);
      expect(error).toBeInstanceOf(Forbidden);
      messages.add(error!.message);
    }
    expect(messages.size).toBe(1);
  });
});

describe("with a person's Access Key", () => {
  const key = async (s: Awaited<ReturnType<typeof setup>>, personId: string, role: Actor["role"], scopes: Scope[]) =>
    (await actorForSecret((await createAccessKey(s.actor(personId, role), { name: "Program", scopes, expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) })).secret)) as KeyActor;

  it("answers as the page does for the same person, but for the names a key is never sent", async () => {
    const s = await setup();
    const all: Scope[] = ["metrics:read", "dashboards:read", "decks:read", "alerts:write"];
    for (const [id, role] of [[s.owner, "owner"], [s.member, "member"]] as const) {
      const page = await metricFlow(s.actor(id, role), s.centre.id);
      const flow = await metricFlowWithKey(await key(s, id, role, all), s.centre.slug);
      const names = (f: MetricFlow) => [...f.nodes, ...f.left].filter((n) => n.name && n.kind !== "access-key" && n.kind !== "offer").map((n) => n.name).sort();
      expect(names(flow)).toEqual(names(page));
    }
  });

  it("sends a Workspace Owner's metrics:read key no Access Key names and no Workspace an Offer goes to", async () => {
    const s = await setup();
    const sender = await createAccessKey(s.actor(s.owner, "owner"), { name: "Secret sender", scopes: ["values:submit"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    await must(db().from("observations").insert({ workspace_id: s.src.id, metric_id: s.centre.id, period_start: "2026-01-01", value: 1, source: "api", access_key_id: sender.id }));
    const page = await metricFlow(s.actor(s.owner, "owner"), s.centre.id);
    expect(of(page, "access-key").map((n) => n.name)).toContain("Secret sender");
    expect(of(page, "offer").map((n) => n.name)).toContain("Company");
    const flow = await metricFlowWithKey(await key(s, s.owner, "owner", ["metrics:read"]), s.centre.slug);
    const text = JSON.stringify(flow);
    for (const secret of ["Secret sender", "Company"]) expect(text).not.toContain(secret);
    for (const n of [...of(flow, "access-key"), ...of(flow, "offer")]) expect(n).toEqual({ id: n.id, kind: n.kind, column: n.column, count: n.count, unseen: true, ...(n.kind === "offer" ? { elsewhere: true } : {}) });
    expect(of(flow, "access-key").length).toBeGreaterThan(0);
    expect(of(flow, "offer").length).toBeGreaterThan(0);
  });

  it("names no dashboard or deck without the scope to read them", async () => {
    const s = await setup();
    const flow = await metricFlowWithKey(await key(s, s.owner, "owner", ["metrics:read"]), s.centre.slug);
    const text = JSON.stringify(flow);
    for (const name of ["Secret board", "Secret deck", "Secret company board", "Secret title"]) expect(text).not.toContain(name);
    expect(text).toContain("Secret forecast");
    expect(of(flow, "dashboard").every((n) => n.unseen)).toBe(true);
  });

  it("gives a Guest's key nothing, and another Organisation's key the answer for a Metric that does not exist", async () => {
    const s = await setup();
    const held = await key(s, s.member, "member", ["metrics:read"]);
    await must(db().from("memberships").update({ role: "guest" }).eq("workspace_id", s.src.id).eq("user_id", s.member));
    await expect(metricFlowWithKey(held, s.centre.slug)).rejects.toThrow();
    const made = await createAccessKey({ personId: s.stranger, workspaceId: s.foreignWorkspace, role: "owner" }, { name: "Program", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    const stranger = (await actorForSecret(made.secret)) as KeyActor;
    const hidden = await metricFlowWithKey(stranger, s.centre.slug).then(() => null, (e: Error) => e.message);
    const none = await metricFlowWithKey(stranger, "m-none").then(() => null, (e: Error) => e.message);
    expect(hidden).toBeTruthy();
    expect(hidden).toBe(none);
  });
});
