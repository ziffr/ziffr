// The CRM sales forecast templates (docs/automations, spec 0043; GLOSSARY: Automation Template, Feed, Metric): HubSpot,
// Salesforce, Pipedrive and Zoho CRM figures for the week that has just ended. Their Code nodes are run as n8n runs them, against
// answers written after each CRM's API description, and the expressions of their requests are worked out the same way.
// No n8n and no CRM account is used: whether the CRMs answer like this is tried by hand (each guide says if it was).
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { repoFile } from "./test/repo-file";

type Param = Record<string, unknown>;
type N8nNode = { name: string; type: string; parameters: Param; executeOnce?: boolean; onError?: string };
type Workflow = { nodes: N8nNode[]; connections: Record<string, { main: { node: string }[][] }>; settings: { timezone?: string } };
type Item = { json: Param };
type Nodes = Record<string, Item[]>;

const load = (crm: string) => JSON.parse(readFileSync(repoFile(`docs/automations/${crm}-forecast-feed.json`), "utf8")) as Workflow;
const nodeOf = (wf: Workflow, name: string) => wf.nodes.find((n) => n.name === name)!;
const one = (json: Param): Item[] => [{ json }];
const CRMS = ["hubspot", "salesforce", "pipedrive", "zoho"] as const;
/** The requests of a template that go to Ziffr; every other one reads the CRM. */
const TO_ZIFFR = ["What is filled", "Send to Ziffr", "What Ziffr recorded"];
const crmReads = (wf: Workflow) => wf.nodes.filter((n) => n.type === "n8n-nodes-base.httpRequest" && !TO_ZIFFR.includes(n.name));

/** A Date whose "now" is `at`, as the Code nodes see it. */
function clockAt(at: string) {
  const now = Date.parse(at);
  return class extends Date {
    constructor(...a: unknown[]) { if (a.length) super(...(a as [number])); else super(now); }
    static now() { return now; }
  };
}
/** Runs one Code node as n8n does: an async function with `$` and `$input`. */
async function run(wf: Workflow, name: string, nodes: Nodes, o: { input?: Item[]; at?: string } = {}): Promise<Item[]> {
  const input = o.input ?? [{ json: {} }];
  const sandbox = { $: (n: string) => ({ first: () => nodes[n][0], all: () => nodes[n] }), $input: { first: () => input[0], all: () => input }, $execution: { id: "42" }, Date: clockAt(o.at ?? MONDAY) };
  return (vm.runInNewContext(`(async function(){${nodeOf(wf, name).parameters.jsCode}})`, sandbox) as () => Promise<Item[]>)();
}
/** The value an n8n expression "={{ … }}" stands for, given what the earlier nodes handed over. */
function worked(value: unknown, nodes: Nodes): string {
  const text = String(value);
  return text.replace(/^=/, "").replace(/\{\{([\s\S]*?)\}\}(?!\})/g, (_, code: string) => String(vm.runInNewContext(code, { $: (n: string) => ({ first: () => nodes[n][0] }) })));
}

// Monday 5 October 2026, noon UTC: the week of 28 September has ended. It starts in the third quarter.
const MONDAY = "2026-10-05T12:00:00Z";
// Monday 19 October 2026: the week of 12 October, in the fourth quarter.
const MID_QUARTER = "2026-10-19T12:00:00Z";
const TEAM = { closedMetric: "closed", pipelineMetric: "pipeline", commitMetric: "commit", bestCaseMetric: "best-case" };
const settings = (o: Param = {}) => one({ ziffrUrl: "https://z.example", timeZone: "Europe/Berlin", currency: "eur", instanceUrl: "https://acme.my.salesforce.com", ...TEAM, ...o });


// ---- what each CRM answers ----
const OPTIONS = ["OMIT", "PIPELINE", "BEST_CASE", "MOST_LIKELY", "COMMIT", "CLOSED"].map((value) => ({ value, label: value }));
const deal = (id: string, owner: string, home: string, category = "PIPELINE", extra: Param = {}) => ({ id, properties: { amount_in_home_currency: home, amount: home, hubspot_owner_id: owner, hs_manual_forecast_category: category, dealname: "SECRET Corp", ...extra } });
/** HubSpot: won deals over two pages, open deals on one. Owner 11 won 100 and 50; open: 200 commit, 300 best case, 400 pipeline, 25 omitted. */
const hubspot = (o: { won?: Param[]; open?: Param[]; options?: unknown } = {}): Nodes => ({
  "Read won deals": o.won?.map((json) => ({ json })) ?? [
    { json: { total: 3, results: [deal("1", "11", "100"), deal("2", "11", "50.25")], paging: { next: { after: "2" } } } },
    { json: { total: 3, results: [deal("3", "22", "1000")] } },
  ],
  "Read open deals": o.open?.map((json) => ({ json })) ?? one({ total: 4, results: [deal("4", "11", "200", "COMMIT"), deal("5", "22", "300", "BEST_CASE"), deal("6", "22", "400"), deal("7", "11", "25", "OMIT")] }),
  "Read forecast categories": one("options" in o ? { options: o.options } : { options: OPTIONS }),
});

const total = (OwnerId: string, amountSum: number | null, extra: Param = {}) => ({ OwnerId, amountSum, dealCount: 2, pricedCount: 2, ...extra });
const ANA = "005000000000001AAA";
const BEN = "005000000000002AAA";

const pd = (id: number, owner_id: number, value: number, extra: Param = {}) => ({ id, owner_id, value, currency: "EUR", title: "SECRET deal", is_deleted: false, ...extra });
const won = (id: number, owner: number, value: number, won_time: string, extra: Param = {}) => pd(id, owner, value, { status: "won", won_time, ...extra });
const open = (id: number, owner: number, value: number, expected_close_date: string | null, extra: Param = {}) => pd(id, owner, value, { status: "open", expected_close_date, ...extra });
const page = (data: unknown, next: string | null = null) => ({ json: { success: true, data, additional_data: { next_cursor: next } } });

/** One Zoho group: the owner comes as an object with an id, or as the id alone. */
const zt = (Owner: unknown, sum: number | null, extra: Param = {}) => ({ Owner, "SUM(Amount)": sum, "COUNT(Amount)": 2, ...extra });

describe("hubspot-forecast-feed.json (the figure table pattern, spec 0130)", () => {
  const wf = load("hubspot");
  const SETTINGS = { ziffrUrl: "https://z.example", timeZone: "UTC", closedMetric: "", pipelineMetric: "", commitMetric: "", bestCaseMetric: "" };
  const TODAY = "2026-10-05T12:00:00Z"; // Monday: September and the third quarter have ended
  const month = (slug: string, figure?: string, extra: Param = {}) => ({ slug, period: "month", current: "2026-10-01", filled: [], ...(figure === undefined ? {} : { figure }), ...extra });
  const quarter = (slug: string, figure?: string) => ({ slug, period: "quarter", current: "2026-10-01", filled: [], ...(figure === undefined ? {} : { figure }) });
  const at = (day: string) => String(Date.parse(`${day}T12:00:00Z`));
  /** Won: owner 11 won 100 on 2 September and 50.25 on 20 September; owner 22 won 1000 on 15 August (the quarter, not the month) and 77 on 3 October (neither). */
  const won = (o: { extra?: Param[] } = {}): Param[] => [
    { total: 4, results: [deal("1", "11", "100", "CLOSED", { closedate: at("2026-09-02") }), deal("2", "11", "50.25", "CLOSED", { closedate: at("2026-09-20") })], paging: { next: { after: "2" } } },
    { total: 4, results: [deal("3", "22", "1000", "CLOSED", { closedate: at("2026-08-15") }), deal("4", "22", "77", "CLOSED", { closedate: at("2026-10-03") }), ...(o.extra ?? [])] },
  ];
  const PAGES = { won: won() };
  /** The whole run after the schedule: Pick periods, Questions, the reads, Figures and the shared Shape values. */
  async function go(metrics: Param[], o: { settings?: Param; owners?: Param[]; at?: string; reads?: Nodes } = {}) {
    const now = o.at ?? TODAY;
    const nodes: Nodes = { Settings: one({ ...SETTINGS, ...o.settings }), "What is filled": one({ name: "CRM", year_start_month: 1, metrics: { items: metrics, next: null } }), Owners: one({ owners: o.owners ?? [] }) };
    nodes["Pick periods"] = await run(wf, "Pick periods", nodes, { at: now });
    nodes.Questions = await run(wf, "Questions", nodes, { at: now });
    Object.assign(nodes, { "Read won deals": hubspot({ won: PAGES.won })["Read won deals"], "Read open deals": hubspot()["Read open deals"], "Read forecast categories": hubspot()["Read forecast categories"] }, o.reads);
    const figures = await run(wf, "Figures", nodes, { at: now });
    const out = figures.length ? await run(wf, "Shape values", nodes, { input: figures, at: now }) : [];
    return { picked: nodes["Pick periods"][0].json as { skipped: { metric: string; why: string }[] }, q: nodes.Questions[0].json as Record<string, unknown>, figures, notes: figures.length ? (figures[0].json.skipped as { why: string }[]).map((n) => n.why).join(" | ") : "", items: (out[0]?.json.items ?? []) as { metric: string; period: string; value: number; note?: string }[], sent: out };
  }
  const by = (r: { items: { metric: string; value: number }[] }) => Object.fromEntries(r.items.map((i) => [i.metric, i.value]));

  it("runs every day, and only reads: two deal searches and one property, the login in n8n's credential", () => {
    const trigger = wf.nodes.find((n) => n.type === "n8n-nodes-base.scheduleTrigger")!;
    expect(trigger.parameters).toEqual({ rule: { interval: [{ triggerAtHour: 9 }] } });
    expect(crmReads(wf).map((n) => `${n.parameters.method} ${n.parameters.url}`)).toEqual([
      "POST https://api.hubapi.com/crm/objects/2026-09/deals/search",
      "POST https://api.hubapi.com/crm/objects/2026-09/deals/search",
      "GET https://api.hubapi.com/crm/properties/2026-09/deals/hs_manual_forecast_category",
    ]);
    for (const n of crmReads(wf)) expect(n.parameters.nodeCredentialType).toBe("hubspotAppToken");
  });
  it("reads every page, and each later read once", () => {
    for (const name of ["Read won deals", "Read open deals"]) {
      const p = (nodeOf(wf, name).parameters.options as { pagination: { pagination: Param } }).pagination.pagination;
      expect(p).toMatchObject({ paginationMode: "updateAParameterInEachRequest", maxRequests: 50 });
      expect(JSON.stringify(p)).toContain("paging.next.after");
    }
    expect(nodeOf(wf, "Read open deals").executeOnce).toBe(true);
    expect(nodeOf(wf, "Read forecast categories")).toMatchObject({ executeOnce: true, onError: "continueRegularOutput" });
  });
  it("asks for the days of the ended periods and the open deals, and never for a name or an owner id", async () => {
    const r = await go([month("m", "closed:owner=11"), quarter("q", "closed"), month("p", "pipeline")]);
    const won_ = r.q.won as { filterGroups: { filters: Param[] }[]; properties: string[]; limit: number };
    expect(won_.filterGroups[0].filters).toEqual([
      { propertyName: "hs_is_closed_won", operator: "EQ", value: "true" },
      { propertyName: "closedate", operator: "GTE", value: String(Date.parse("2026-07-01T00:00:00Z")) },
      { propertyName: "closedate", operator: "LT", value: String(Date.parse("2026-10-01T00:00:00Z")) },
    ]);
    expect((r.q.open as { filterGroups: { filters: Param[] }[] }).filterGroups[0].filters).toEqual([{ propertyName: "hs_is_closed", operator: "EQ", value: "false" }]);
    expect(won_.limit).toBe(200);
    expect(won_.properties).toEqual(["amount", "amount_in_home_currency", "deal_currency_code", "hubspot_owner_id", "hs_manual_forecast_category", "closedate"]);
    expect(JSON.stringify(r.q)).not.toMatch(/owner_id\W+EQ|"11"/);
  });
  it("fills a month and a quarter in one run, each for its own ended period, per team and per owner", async () => {
    const r = await go([month("won-month", "closed"), quarter("won-quarter", "closed"), month("won-ana", "closed:owner=11"), month("won-ben", "closed:owner=22"), quarter("pipe-quarter", "pipeline")]);
    expect(r.items.map((i) => [i.metric, i.period, i.value])).toEqual([
      ["won-month", "2026-09-01", 150.25], ["won-quarter", "2026-07-01", 1150.25], ["won-ana", "2026-09-01", 150.25], ["won-ben", "2026-09-01", 0], ["pipe-quarter", "2026-07-01", 925],
    ]);
    expect(JSON.stringify(r.sent)).not.toMatch(/SECRET/);
  });
  it("sums commit and best case as closed plus the open deals of the category, and files snapshots late with a note", async () => {
    const r = await go([month("c", "commit"), month("b", "best-case"), month("p", "pipeline"), month("co", "commit:owner=22")]);
    expect(by(r)).toEqual({ c: 150.25 + 200, b: 150.25 + 200 + 300 + 25 * 0, p: 925, co: 300 * 0 });
    expect(r.items.find((i) => i.metric === "p")!.note).toMatch(/pproximate/);
    expect((await go([month("p", "pipeline")], { at: "2026-10-02T12:00:00Z" })).items[0].note).toBeUndefined();
    expect((await go([month("c", "closed")])).items[0].note).toBeUndefined();
  });
  it("reads the won deals for best case alone, and for best case with pipeline only, and stops for a figure it does not know", async () => {
    const alone = await go([month("b", "best-case")]);
    expect(alone.q.needWon).toBe(true);
    expect(by(alone)).toEqual({ b: 150.25 + 200 + 300 + 0 });
    const both = await go([month("b", "best-case"), month("p", "pipeline")]);
    expect(both.q.needWon).toBe(true);
    expect(by(both).b).toBe(by(alone).b);
    expect((await go([month("p", "pipeline")])).q.needWon).toBe(false);
    // The open deals of the shared fixture hold nothing in best case beyond the above: the sum stays closed + open categories.
    await expect(run(wf, "Figures", { "Pick periods": one({ today: "2026-10-05", skipped: [], jobs: [{ metric: "x", unit: "month", period: "2026-09-01", from: "2026-09-01", to: "2026-09-30", figure: { name: "bestCase", kind: "snapshot", args: {} }, mode: "now" }] }), Questions: one({ windows: {}, needWon: false, needOpen: true }), "Read open deals": hubspot()["Read open deals"], "Read forecast categories": hubspot()["Read forecast categories"] }, { at: TODAY })).rejects.toThrow(/not one this template adds up|were not read/);
  });
  it("takes the figure text as data: a quote, a semicolon or an id that is not digits is skipped and never reaches a search", async () => {
    const bad = ["closed:owner=1'", "closed;drop", "closed:owner=abc", "closed:stage=won", "forecast", "closed:owner=1' or (1=1"];
    const r = await go([month("good", "closed"), ...bad.map((f, i) => month(`bad${i}`, f))]);
    expect(r.items.map((i) => i.metric)).toEqual(["good"]);
    expect(r.picked.skipped.map((s) => s.metric).sort()).toEqual(bad.map((_, i) => `bad${i}`));
    expect(JSON.stringify(r.q)).not.toMatch(/drop|owner=|abc|1' or|1=1/);
  });
  it("counts a weekly closed-qtd figure since the quarter began, and a week over two quarters for the one it starts in; closed stays the week", async () => {
    const week = (slug: string, figure?: string) => ({ slug, period: "week", current: "2026-10-05", filled: [], ...(figure === undefined ? {} : { figure }) });
    // The week that ended is 28 September to 4 October: it belongs to the third quarter.
    const r = await go([week("won-week", "closed"), week("qtd", "closed-qtd"), week("qtd-ana", "closed-qtd:owner=11"), week("call", "commit-qtd"), week("old")], { settings: { closedMetric: "old" } });
    expect(by(r)).toMatchObject({ "won-week": 77, qtd: 1150.25, "qtd-ana": 150.25, old: 1150.25 });
    expect(by(r).call).toBeGreaterThanOrEqual(1150.25);
  });
  it("keeps the old settings as the fallback: the slugs in the Settings and the table Owners name the figure of a Metric that has none", async () => {
    const r = await go([month("closed-all"), month("closed-ana"), month("other")], { settings: { closedMetric: "closed-all" }, owners: [{ owner: "11", closed: "closed-ana" }] });
    expect(by(r)).toEqual({ "closed-all": 150.25, "closed-ana": 150.25 });
    await expect(go([month("x")], { settings: { closedMetric: "Closed All" } })).rejects.toThrow(/closedMetric is not a Metric slug/);
  });
  it("sends nothing when HubSpot has more deals than were read, or answers something else", async () => {
    await expect(go([month("m", "pipeline")], { reads: { "Read open deals": [{ json: { results: [], paging: { next: { after: "10000" } } } }] } })).rejects.toThrow(/more deals than this template reads/);
    await expect(go([month("m", "closed")], { reads: { "Read won deals": [{ json: { status: "error" } }] } })).rejects.toThrow(/did not answer with a list of deals/);
  });
  it("uses the amount in the company currency, counts a deal without an amount as 0, and will not mix currencies", async () => {
    const d = (id: string, home: string, extra: Param) => deal(id, "11", home, "CLOSED", { closedate: at("2026-09-02"), ...extra });
    const r = await go([month("m", "closed")], { reads: { "Read won deals": [{ json: { results: [d("1", "90", { amount: "100", deal_currency_code: "USD" }), d("2", "", { amount: "" })] } }] } });
    expect(by(r).m).toBe(90);
    expect(r.notes).toMatch(/1 deal\(s\) have no amount/);
    await expect(go([month("m", "closed")], { reads: { "Read won deals": [{ json: { results: [d("1", "", { amount: "100", deal_currency_code: "USD" })] } }] } })).rejects.toThrow(/in USD without its amount in your company currency/);
  });
  it("checks that the forecast categories exist, but only when commit or best case is wanted", async () => {
    await expect(go([month("m", "commit")], { reads: { "Read forecast categories": one({ options: [{ value: "commit" }] }) } })).rejects.toThrow(/no forecast category COMMIT; it has: commit/);
    await expect(go([month("m", "best-case")], { reads: { "Read forecast categories": one({}) } })).rejects.toThrow(/did not say which forecast categories/);
    expect(by(await go([month("m", "closed"), month("p", "pipeline")], { reads: { "Read forecast categories": one({}) } }))).toEqual({ m: 150.25, p: 925 });
  });
  it("sends 0 for what the deals add up to as nothing, and nothing for what HubSpot shows no deal of", async () => {
    const empty = { "Read won deals": [{ json: { total: 0, results: [] } }] };
    expect(by(await go([month("c", "closed"), month("p", "pipeline")], { reads: { "Read won deals": [{ json: { results: [deal("9", "22", "5", "CLOSED", { closedate: at("2026-01-01") })] } }] } }))).toEqual({ c: 0, p: 925 });
    const r = await go([month("c", "closed"), month("a", "pipeline:owner=999")], { reads: empty });
    expect(by(r)).toEqual({ c: 0 });
    expect(r.notes).toMatch(/no deal of that owner.*nothing is sent/);
  });
  it("-qtd figures leave out open deals expected after the quarter or without a close date; plain figures keep them", async () => {
    const d = (id: string, day: string, category = "COMMIT") => deal(id, "11", "1", category, day ? { closedate: at(day) } : {});
    const open = one({ total: 5, results: [d("a", "2026-06-01"), deal("b", "11", "10", "PIPELINE", { closedate: at("2026-09-30") }), d("c", "2026-10-01"), d("e", ""), deal("f", "11", "100", "BEST_CASE", { closedate: at("2026-10-01") })] });
    const r = await go([month("pipe", "pipeline"), month("pipe-qtd", "pipeline-qtd"), month("commit-qtd", "commit-qtd"), month("best-qtd", "best-case-qtd")], { reads: { "Read open deals": open }, settings: {} });
    // Won in the quarter up to the end of September: 100 + 50.25 + 1000. Open in the quarter: a (1, overdue) and b (10).
    expect(by(r)).toEqual({ pipe: 113, "pipe-qtd": 11, "commit-qtd": 1151.25, "best-qtd": 1151.25 });
    expect(r.notes).toContain("1 open deal(s) without a close date");
  });
});

describe("quarter to date (all four CRM templates with periods)", () => {
  const week = (slug: string, figure?: string) => ({ slug, period: "week", current: "2026-12-21", filled: [], ...(figure === undefined ? {} : { figure }) });
  const month = (slug: string, figure?: string) => ({ slug, period: "month", current: "2026-12-01", filled: [], ...(figure === undefined ? {} : { figure }) });
  it.each(["hubspot", "salesforce", "pipedrive", "zoho"] as const)("%s: -qtd figures and a weekly Metric of the old settings start with the quarter; all else keeps its period", async (crm) => {
    const wf = load(crm);
    const now = "2026-12-23T12:00:00Z";
    const nodes: Nodes = { Settings: one({ timeZone: "UTC", closedMetric: "old-week", pipelineMetric: "old-pipe", commitMetric: "", bestCaseMetric: "" }), "What is filled": one({ name: "CRM", year_start_month: 2, metrics: { items: [week("plain", "closed"), week("qtd", "closed-qtd"), week("old-week"), week("old-pipe"), month("month-qtd", "closed-qtd")], next: null } }), Owners: one({ owners: [] }) };
    const jobs = (await run(wf, "Pick periods", nodes, { at: now }))[0].json.jobs as { metric: string; from: string; to: string; figure: { name: string } }[];
    // The year starts in February, so the quarter is November to January.
    expect(Object.fromEntries(jobs.map((j) => [j.metric, `${j.figure.name} ${j.from} ${j.to}`]))).toEqual({
      plain: "closed 2026-12-14 2026-12-20", qtd: "closed 2026-11-01 2026-12-20", "old-week": "closed 2026-11-01 2026-12-20", "old-pipe": "pipeline 2026-11-01 2026-12-20", "month-qtd": "closed 2026-11-01 2026-11-30",
    });
  });
});

describe("salesforce-forecast-feed.json (the figure table pattern, spec 0130)", () => {
  const wf = load("salesforce");
  const SETTINGS = { ziffrUrl: "https://z.example", timeZone: "UTC", instanceUrl: "https://acme.my.salesforce.com", closedMetric: "", pipelineMetric: "", commitMetric: "", bestCaseMetric: "" };
  const TODAY = "2026-10-05T12:00:00Z"; // Monday: September and the third quarter have ended
  const month = (slug: string, figure?: string, extra: Param = {}) => ({ slug, period: "month", current: "2026-10-01", filled: [], ...(figure === undefined ? {} : { figure }), ...extra });
  const quarter = (slug: string, figure?: string) => ({ slug, period: "quarter", current: "2026-10-01", filled: [], ...(figure === undefined ? {} : { figure }) });
  const ana = ANA.toLowerCase();
  /** The default answers: won 150.25 (Ana) and 1000 (Ben); open: 200 commit, 300 best case, 400 pipeline and 25 omitted. */
  const WON = { done: true, totalSize: 2, records: [total(ANA, 150.25), total(BEN, 1000)] };
  const OPEN = { done: true, records: [total(ANA, 200, { ForecastCategory: "Forecast" }), total(BEN, 300, { ForecastCategory: "BestCase" }), total(BEN, 400, { ForecastCategory: "Pipeline" }), total(ANA, 25, { ForecastCategory: "Omitted" })] };
  /** The whole run after the schedule: Pick periods, Questions, one answer for each question, Figures and the shared Shape values. */
  async function go(metrics: Param[], o: { settings?: Param; owners?: Param[]; at?: string; answer?: (q: { key: string; query: string }) => Param } = {}) {
    const at = o.at ?? TODAY;
    const nodes: Nodes = { Settings: one({ ...SETTINGS, ...o.settings }), "What is filled": one({ name: "CRM", year_start_month: 1, metrics: { items: metrics, next: null } }), Owners: one({ owners: o.owners ?? [] }) };
    nodes["Pick periods"] = await run(wf, "Pick periods", nodes, { at });
    nodes.Questions = await run(wf, "Questions", nodes, { at });
    const answer = o.answer ?? ((q) => (q.key === "open" ? OPEN : WON));
    nodes["Read totals"] = nodes.Questions.map((i) => ({ json: answer(i.json as { key: string; query: string }) }));
    const figures = await run(wf, "Figures", nodes, { at });
    const out = figures.length ? await run(wf, "Shape values", nodes, { input: figures, at }) : [];
    return { picked: nodes["Pick periods"][0].json as { skipped: { metric: string; why: string }[] }, questions: nodes.Questions.map((i) => i.json as { key: string; query: string; idle?: boolean }), figures, items: (out[0]?.json.items ?? []) as { metric: string; period: string; value: number; note?: string }[], sent: out };
  }
  const by = (r: { items: { metric: string; value: number }[] }) => Object.fromEntries(r.items.map((i) => [i.metric, i.value]));

  it("runs every day, and only reads: one GET to the Salesforce address of the Settings, once for each question, retried", () => {
    const trigger = wf.nodes.find((n) => n.type === "n8n-nodes-base.scheduleTrigger")!;
    expect(trigger.parameters).toEqual({ rule: { interval: [{ triggerAtHour: 9 }] } });
    expect(crmReads(wf).map((n) => n.name)).toEqual(["Read totals"]);
    const n = crmReads(wf)[0];
    expect(n.parameters).toMatchObject({ method: "GET", nodeCredentialType: "salesforceOAuth2Api" });
    expect(worked(n.parameters.url, { Settings: one({ instanceUrl: "https://acme.my.salesforce.com/ " }) })).toBe("https://acme.my.salesforce.com/services/data/v62.0/query");
    expect((n as N8nNode & { retryOnFail?: boolean }).retryOnFail).toBe(true);
    expect(wf.connections["Pick periods"].main[0][0].node).toBe("Questions");
    expect(wf.connections.Questions.main[0][0].node).toBe("Read totals");
    expect(wf.connections["Read totals"].main[0][0].node).toBe("Figures");
  });
  it("gives a read no host to call, and so no login, for an address that is not Salesforce's, and stops before any question", async () => {
    for (const instanceUrl of ["https://evil.example", "http://acme.my.salesforce.com", "https://acme.salesforce.com.evil.example", "https://evil.example/.salesforce.com", "https://a@evil.example#.salesforce.com", "https://acme.my.salesforce.com/path"]) {
      expect(worked(crmReads(wf)[0].parameters.url, { Settings: one({ instanceUrl }) }), instanceUrl).toBe("/services/data/v62.0/query");
    }
    for (const instanceUrl of ["https://evil.example", "http://acme.my.salesforce.com", "https://REPLACE-WITH-YOUR-DOMAIN.example"]) await expect(go([month("m", "closed")], { settings: { instanceUrl } }), instanceUrl).rejects.toThrow(/instanceUrl/);
    await expect(go([month("m", "closed")], { settings: { instanceUrl: "https://acme--uat.sandbox.my.salesforce.com/" } })).resolves.toBeTruthy();
  });
  it("asks Salesforce for the days of the ended period, grouped by owner, and the open pipeline as it stands: totals and owner ids only", async () => {
    const r = await go([month("m", "closed"), month("p", "pipeline")]);
    expect(r.questions.find((q) => q.key.startsWith("won"))!.query).toBe("SELECT OwnerId, SUM(Amount) amountSum, COUNT(Id) dealCount, COUNT(Amount) pricedCount FROM Opportunity WHERE IsWon = true AND CloseDate >= 2026-09-01 AND CloseDate <= 2026-09-30 GROUP BY OwnerId");
    expect(r.questions.find((q) => q.key === "open")!.query).toBe("SELECT OwnerId, ForecastCategory, SUM(Amount) amountSum, COUNT(Id) dealCount, COUNT(Amount) pricedCount FROM Opportunity WHERE IsClosed = false GROUP BY OwnerId, ForecastCategory");
  });
  it("fills a month and a quarter in one run, each for its own ended period, and asks one question for what Metrics share", async () => {
    const r = await go([month("won-month", "closed"), quarter("won-quarter", "closed"), month("won-ana", `closed:owner=${ana}`), quarter("pipe-quarter", "pipeline"), month("commit-month", "commit")]);
    expect(r.questions.map((q) => q.key).sort()).toEqual(["open", "won|2026-07-01|2026-09-30", "won|2026-09-01|2026-09-30"]);
    expect(r.items.map((i) => [i.metric, i.period, i.value])).toEqual([
      ["won-month", "2026-09-01", 1150.25], ["won-quarter", "2026-07-01", 1150.25], ["won-ana", "2026-09-01", 150.25], ["pipe-quarter", "2026-07-01", 900], ["commit-month", "2026-09-01", 1350.25],
    ]);
    expect(JSON.stringify(r.sent)).not.toMatch(/SECRET|005000000000/);
  });
  it("adds closed and the open forecast categories for commit and best case, for the team and for one owner by the 18-character id", async () => {
    const r = await go([month("c", "commit"), month("b", "bestcase"), month("c-ana", `commit:owner=${ana}`), month("b-ben", `bestcase:owner=${BEN.toLowerCase()}`), month("p-ben", `pipeline:owner=${BEN.toLowerCase()}`)]);
    expect(by(r)).toEqual({ c: 1350.25, b: 1650.25, "c-ana": 350.25, "b-ben": 1300, "p-ben": 700 });
  });
  it("leaves opportunities in the forecast category Omitted out of the pipeline, and counts an owner or team with only those as a true 0", async () => {
    const only = { done: true, records: [total(ANA, 25, { ForecastCategory: "Omitted" })] };
    const metrics = [month("p", "pipeline"), month("p-qtd", "pipeline-qtd"), month("p-ana", `pipeline:owner=${ana}`)];
    expect(by(await go(metrics, { answer: () => only }))).toEqual({ p: 0, "p-qtd": 0, "p-ana": 0 });
  });
  it("files the open pipeline of an ended period with a note that says it is approximate once the closing days are over, and none inside them", async () => {
    const late = (await go([month("p", "pipeline")])).items[0];
    expect(late).toMatchObject({ metric: "p", period: "2026-09-01", value: 900 });
    expect(late.note).toMatch(/pproximate/);
    expect((await go([month("p", "pipeline")], { at: "2026-10-02T12:00:00Z" })).items[0].note).toBeUndefined();
    // Closed opportunities are read for the ended period itself, so they are exact whenever they are read.
    expect((await go([month("c", "closed")])).items[0].note).toBeUndefined();
  });
  it("takes the figure text as data: one with a quote, a semicolon or an id that is not letters and digits is skipped and never reaches a question", async () => {
    const bad = ["closed:owner=1'", "closed;drop", "closed:owner=abc", "closed:owner=00500000000000'", "closed:stage=won", "forecast", "closed:owner=005000000000001aaa' or Id != '", "bestCase", "closed:owner=005000000000001aaaa", "closed:owner=005000000000001", "closed:owner=005000000000001aa"];
    const r = await go([month("good", "closed"), ...bad.map((f, i) => month(`bad${i}`, f))]);
    expect(r.items.map((i) => i.metric)).toEqual(["good"]);
    expect(r.picked.skipped.map((s) => s.metric).sort()).toEqual(bad.map((_, i) => `bad${i}`).sort());
    expect(JSON.stringify(r.questions)).not.toMatch(/drop|owner=|abc|' or|!=|005000000000001/);
  });
  it("keeps the old settings as the fallback: the slugs in the Settings and the table Owners name the figure of a Metric that has none", async () => {
    const r = await go([month("closed-team"), month("pipe-team"), month("commit-team"), month("closed-ana"), month("other")], {
      settings: { closedMetric: "closed-team", pipelineMetric: "pipe-team", commitMetric: "commit-team" }, owners: [{ owner: ANA, closed: "closed-ana" }],
    });
    expect(by(r)).toEqual({ "closed-team": 1150.25, "pipe-team": 900, "commit-team": 1350.25, "closed-ana": 150.25 });
    expect(r.picked.skipped.map((s) => s.metric)).toEqual(["other"]);
    await expect(go([month("a")], { settings: { closedMetric: "Not A Slug" } })).rejects.toThrow(/closedMetric/);
    // A figure the Feed names wins over the Settings.
    expect(by(await go([month("closed-team", "pipeline")], { settings: { closedMetric: "closed-team" } }))).toEqual({ "closed-team": 900 });
  });
  it("never matches an owner by the start of a 15-character id: two ids that differ only in case stay two, and a text that fits both sends nothing", async () => {
    const A = "005AbcdefghijkLIAQ", B = "005abcdefghijklAAA";
    const answer = () => ({ done: true, records: [total(A, 10), total(B, 20)] });
    const r = await go([month("a", `closed:owner=${A.toLowerCase()}`), month("b", `closed:owner=${B.toLowerCase()}`), month("short", "closed:owner=005abcdefghijkl")], { answer });
    expect(by(r)).toEqual({ a: 10, b: 20 });
    expect(r.picked.skipped.map((s) => s.metric)).toEqual(["short"]);
    // Should the answers ever hold two ids that read alike, nothing is sent for the figure.
    const clash = await go([month("a", `closed:owner=${A.toLowerCase()}`), month("t", "closed")], { answer: () => ({ done: true, records: [total(A, 10), total(A.toLowerCase(), 20)] }) });
    expect(by(clash)).toEqual({ t: 30 });
  });
  it("makes a 15-character id of the Owners table 18 characters long from its own case, and takes no other", async () => {
    const A = "005AbcdefghijkLIAQ", B = "005abcdefghijklAAA";
    const answer = () => ({ done: true, records: [total(A, 10), total(B, 20)] });
    const r = await go([month("a"), month("b")], { answer, owners: [{ owner: A.slice(0, 15), closed: "a" }, { owner: B, closed: "b" }] });
    expect(by(r)).toEqual({ a: 10, b: 20 });
    await expect(go([month("a")], { owners: [{ owner: "005abc", closed: "a" }] })).rejects.toThrow(/not a Salesforce user id/);
  });
  it("ends quietly when every period already has a value, and fails with the reason when nothing can be read", async () => {
    expect((await go([month("m", "closed", { filled: ["2026-09-01"] })])).sent).toEqual([]);
    await expect(go([month("m", "closed")], { answer: () => ({ done: true, records: [] }) })).rejects.toThrow(/no opportunity/);
    // A figure that finds nothing is skipped by itself: the others still go.
    expect(by(await go([month("m", "closed:owner=005999999999999aaa"), month("t", "closed")]))).toEqual({ t: 1150.25 });
  });
  it("sends nothing when there are more groups than one query gives, or a category it does not know, and counts a total without amounts as 0 with a note", async () => {
    await expect(go([month("m", "pipeline")], { answer: () => ({ done: false, records: [] }) })).rejects.toThrow(/more groups than one query/);
    await expect(go([month("m", "pipeline")], { answer: () => ({ message: "no" }) })).rejects.toThrow(/did not answer/);
    await expect(go([month("m", "pipeline")], { answer: () => ({ done: true, records: [total(ANA, 1, { ForecastCategory: "Commit" })] }) })).rejects.toThrow(/does not know: Commit/);
    const r = await go([month("m", "closed")], { answer: () => ({ done: true, records: [total(ANA, null, { dealCount: 3, pricedCount: 0 })] }) });
    expect(r.items[0]).toMatchObject({ metric: "m", value: 0 });
    expect(r.items[0].note).toMatch(/3 opportunity\(ies\) have no amount/);
  });
  it("holds no Metric list and no schedule settings in the Settings", () => {
    expect(JSON.stringify(nodeOf(wf, "Settings"))).not.toMatch(/closingDays|lookback/);
  });
  it("asks for the open opportunities up to the quarter's end for -qtd figures, and leaves the plain ones without a date", async () => {
    const r = await go([month("pipe", "pipeline"), month("pipe-qtd", "pipeline-qtd"), quarter("commit-qtd", "commit-qtd")], {
      answer: (q) => (q.key === "open" ? OPEN : q.key.startsWith("open|") ? { done: true, records: [total(ANA, 7, { ForecastCategory: "Forecast" })] } : WON),
    });
    expect(r.questions.map((q) => q.key).sort()).toEqual(["open", "open|2026-09-30", "won|2026-07-01|2026-09-30"]);
    expect(r.questions.find((q) => q.key === "open|2026-09-30")!.query).toContain("WHERE IsClosed = false AND CloseDate <= 2026-09-30 GROUP BY OwnerId, ForecastCategory");
    expect(by(r)).toEqual({ pipe: 900, "pipe-qtd": 7, "commit-qtd": 1157.25 });
  });
});

describe("pipedrive-forecast-feed.json (the figure table pattern, spec 0130)", () => {
  const wf = load("pipedrive");
  const SETTINGS = { ziffrUrl: "https://z.example", timeZone: "UTC", currency: "eur", closedMetric: "", pipelineMetric: "" };
  const TODAY = "2026-10-05T12:00:00Z"; // Monday: September and the third quarter have ended
  const month = (slug: string, figure?: string, extra: Param = {}) => ({ slug, period: "month", current: "2026-10-01", filled: [], ...(figure === undefined ? {} : { figure }), ...extra });
  const quarter = (slug: string, figure?: string) => ({ slug, period: "quarter", current: "2026-10-01", filled: [], ...(figure === undefined ? {} : { figure }) });
  /** Won: two of owner 11 in September (one in the first minute), one of owner 22, one in August (outside the month), one in July (inside the quarter). */
  const WON = [won(1, 11, 100, "2026-09-01T00:00:30Z"), won(2, 11, 50.25, "2026-09-30T23:59:00Z"), won(3, 22, 1000, "2026-09-15 12:00:00"), won(4, 22, 888, "2026-08-31T23:59:00Z"), won(5, 11, 10, "2026-07-02T08:00:00Z")];
  const OPEN = [open(6, 11, 200, "2026-10-01"), open(7, 22, 400, null), open(8, 123, 5, "2026-11-01")];
  /** The whole run after the schedule: Pick periods, Questions, both reads (the first one over two pages), Figures and Shape values. */
  async function go(metrics: Param[], o: { settings?: Param; owners?: Param[]; at?: string; won?: Item[]; open?: Item[] } = {}) {
    const at = o.at ?? TODAY;
    const nodes: Nodes = { Settings: one({ ...SETTINGS, ...o.settings }), "What is filled": one({ name: "CRM", year_start_month: 1, metrics: { items: metrics, next: null } }), Owners: one({ owners: o.owners ?? [] }) };
    nodes["Pick periods"] = await run(wf, "Pick periods", nodes, { at });
    nodes.Questions = await run(wf, "Questions", nodes, { at });
    nodes["Read won deals"] = o.won ?? [page(WON.slice(0, 2), "abc"), page(WON.slice(2))];
    nodes["Read open deals"] = o.open ?? [page(OPEN)];
    const figures = await run(wf, "Figures", nodes, { at });
    const out = figures.length ? await run(wf, "Shape values", nodes, { input: figures, at }) : [];
    return { picked: nodes["Pick periods"][0].json as { skipped: { metric: string; why: string }[] }, asked: nodes.Questions[0].json as { wonFrom: string | null; wonSince: string; openSince: string }, nodes, figures, items: (out[0]?.json.items ?? []) as { metric: string; period: string; value: number; note?: string }[], sent: out };
  }
  const by = (r: { items: { metric: string; value: number }[] }) => Object.fromEntries(r.items.map((i) => [i.metric, i.value]));

  it("runs every day, and only reads: two v2 GET lists of deals with the token in a credential, every page, retried", () => {
    const trigger = wf.nodes.find((n) => n.type === "n8n-nodes-base.scheduleTrigger")!;
    expect(trigger.parameters).toEqual({ rule: { interval: [{ triggerAtHour: 9 }] } });
    const reads = crmReads(wf);
    expect(reads.map((n) => n.name)).toEqual(["Read won deals", "Read open deals"]);
    for (const n of reads) {
      expect(n.parameters).toMatchObject({ method: "GET", url: "https://api.pipedrive.com/api/v2/deals", genericAuthType: "httpHeaderAuth" });
      expect(JSON.stringify(n.parameters.options)).toContain("additional_data.next_cursor");
      expect(JSON.stringify(n.parameters)).not.toMatch(/api_token/);
      expect((n as N8nNode & { retryOnFail?: boolean }).retryOnFail).toBe(true);
    }
    const query = (name: string) => Object.fromEntries((nodeOf(wf, name).parameters.queryParameters as { parameters: { name: string; value: string }[] }).parameters.map((p) => [p.name, worked(p.value, { Questions: one({ wonSince: "2026-08-30T00:00:00Z", openSince: "2000-01-01T00:00:00Z" }) })]));
    expect(query("Read won deals")).toEqual({ status: "won", updated_since: "2026-08-30T00:00:00Z", limit: "500" });
    expect(query("Read open deals")).toEqual({ status: "open", updated_since: "2000-01-01T00:00:00Z", limit: "500" });
    expect(nodeOf(wf, "Read open deals").executeOnce).toBe(true);
    expect(wf.connections["Pick periods"].main[0][0].node).toBe("Questions");
    expect(wf.connections.Questions.main[0][0].node).toBe("Read won deals");
    expect(wf.connections["Read open deals"].main[0][0].node).toBe("Figures");
  });
  it("asks for won deals changed since two days before the earliest day needed, and reads nothing when no figure needs a list", async () => {
    const r = await go([month("m", "closed"), quarter("q", "closed"), month("p", "pipeline")]);
    expect(r.asked).toEqual({ wonFrom: "2026-07-01", wonSince: "2026-06-29T00:00:00Z", openSince: "2000-01-01T00:00:00Z" });
    const onlyOpen = await go([month("p", "pipeline")]);
    expect(onlyOpen.asked).toEqual({ wonFrom: null, wonSince: "2999-01-01T00:00:00Z", openSince: "2000-01-01T00:00:00Z" });
    expect((await go([month("m", "closed")])).asked.openSince).toBe("2999-01-01T00:00:00Z");
  });
  it("fills a month and a quarter in one run, each for its own ended period, by the day the deal was won", async () => {
    const r = await go([month("won-month", "closed"), quarter("won-quarter", "closed"), month("won-ana", "closed:owner=11"), month("pipe-month", "pipeline"), quarter("pipe-ana", "pipeline:owner=11")]);
    // September: 100 + 50.25 + 1000 (the 23:59 deal of 30 September counts, the one of 31 August does not); the quarter adds the July deal.
    expect(r.items.map((i) => [i.metric, i.period, i.value])).toEqual([
      ["won-month", "2026-09-01", 1150.25], ["won-quarter", "2026-07-01", 1160.25 + 888], ["won-ana", "2026-09-01", 150.25], ["pipe-month", "2026-09-01", 605], ["pipe-ana", "2026-07-01", 200],
    ]);
    expect(JSON.stringify(r.sent)).not.toMatch(/SECRET/);
  });
  it("uses the time zone of the Settings for the day a deal was won, and takes a time without a zone as UTC", async () => {
    const deals = [page([won(1, 11, 100, "2026-09-30T22:30:00Z"), won(2, 11, 7, "2026-08-31 22:30:00")])];
    expect(by(await go([month("m", "closed")], { won: deals }))).toEqual({ m: 100 });
    expect(by(await go([month("m", "closed")], { won: deals, settings: { timeZone: "Europe/Berlin" } }))).toEqual({ m: 7 });
  });
  it("files the open pipeline of an ended period with a note that says it is approximate once the closing days are over, and none inside them", async () => {
    const late = (await go([month("p", "pipeline")])).items[0];
    expect(late).toMatchObject({ metric: "p", period: "2026-09-01", value: 605 });
    expect(late.note).toMatch(/pproximate/);
    expect((await go([month("p", "pipeline")], { at: "2026-10-02T12:00:00Z" })).items[0].note).toBeUndefined();
    expect((await go([month("c", "closed")])).items[0].note).toBeUndefined();
  });
  it("takes the figure text as data: one with a quote, a semicolon or an id that is not a number is skipped and never reaches a request", async () => {
    const bad = ["closed:owner=1'", "closed;drop", "closed:owner=abc", "closed:owner=012", "closed:stage=won", "forecast", "commit", "closed:owner=1' or (1=1"];
    const r = await go([month("good", "closed"), ...bad.map((f, i) => month(`bad${i}`, f))]);
    expect(r.items.map((i) => i.metric)).toEqual(["good"]);
    expect(r.picked.skipped.map((s) => s.metric).sort()).toEqual(bad.map((_, i) => `bad${i}`));
    expect(JSON.stringify(r.asked)).not.toMatch(/drop|owner=|abc|1' or|1=1/);
  });
  it("matches an owner by the whole id: 12 is not 123, 012 or 1", async () => {
    const deals = { won: [page([won(1, 123, 5, "2026-09-10T10:00:00Z"), won(2, 12, 7, "2026-09-10T10:00:00Z"), won(3, 1, 11, "2026-09-10T10:00:00Z")])], open: [page([open(4, 123, 20, null), open(5, 12, 30, null)])] };
    const r = await go([month("a", "closed:owner=12"), month("b", "closed:owner=123"), month("c", "closed:owner=1"), month("d", "pipeline:owner=12"), month("e", "closed:owner=2")], deals);
    expect(by(r)).toEqual({ a: 7, b: 5, c: 11, d: 30 });
    expect(r.picked.skipped.length + r.items.length).toBeGreaterThan(0);
    expect((r.figures[0].json.skipped as { metric: string }[]).map((s) => s.metric)).toEqual(["e"]);
  });
  it("fails closed on a figure the template does not read, and on a closed figure with no window of won deals", async () => {
    const r = await go([month("m", "closed")]);
    const run2 = (jobs: Param[], asked: Param) => run(wf, "Figures", { ...r.nodes, "Pick periods": one({ today: "2026-10-05", skipped: [], jobs }), Questions: one(asked) });
    const job = (name: string, from = "2026-09-01") => ({ metric: "m", unit: "month", period: "2026-09-01", from, to: "2026-09-30", figure: { name, kind: "range", args: {} }, mode: "range" });
    await expect(run2([job("best-case")], r.asked)).rejects.toThrow(/not one this template reads/);
    await expect(run2([job("closed")], { wonFrom: null, wonSince: "2999-01-01T00:00:00Z", openSince: "2999-01-01T00:00:00Z" })).rejects.toThrow(/no window of won deals/);
    await expect(run2([job("closed", "2026-06-01")], r.asked)).rejects.toThrow(/no window of won deals/);
    await expect(run(wf, "Questions", { ...r.nodes, "Pick periods": one({ jobs: [job("commit")], skipped: [] }) })).rejects.toThrow(/not one this template reads/);
  });
  it("keeps the old settings as the fallback: the slugs in the Settings and the table Owners name the figure of a Metric that has none", async () => {
    const r = await go([month("closed-team"), month("pipe-team"), month("closed-ana"), month("other")], { settings: { closedMetric: "closed-team", pipelineMetric: "pipe-team" }, owners: [{ owner: "11", closed: "closed-ana" }] });
    expect(by(r)).toEqual({ "closed-team": 1150.25, "pipe-team": 605, "closed-ana": 150.25 });
    expect(r.picked.skipped.map((s) => s.metric)).toEqual(["other"]);
    await expect(go([month("a")], { settings: { closedMetric: "Not A Slug" } })).rejects.toThrow(/closedMetric/);
    await expect(go([month("a")], { owners: [{ owner: "Ana", closed: "x" }] })).rejects.toThrow(/not a Pipedrive user id/);
    await expect(go([month("a")], { owners: [{ owner: "011", closed: "x" }] })).rejects.toThrow(/not a Pipedrive user id/);
    expect(by(await go([month("closed-team", "pipeline")], { settings: { closedMetric: "closed-team" } }))).toEqual({ "closed-team": 605 });
  });
  it("ends quietly when every period already has a value, and sends nothing (not 0) for a figure that finds no deal", async () => {
    expect((await go([month("m", "closed", { filled: ["2026-09-01"] })])).sent).toEqual([]);
    await expect(go([month("m", "closed")], { won: [page(null)] })).rejects.toThrow(/showed no deal at all/);
    expect(by(await go([month("m", "closed:owner=99"), month("t", "closed")]))).toEqual({ t: 1150.25 });
  });
  it("adds up one currency only, counts a deal with no value as 0 with a note, and stops on pages left over or a refused call", async () => {
    await expect(go([month("m", "pipeline")], { open: [page([open(5, 11, 200, null, { currency: "USD" })])] })).rejects.toThrow(/not in EUR \(USD\)/);
    await expect(go([month("m", "closed")], { settings: { currency: "REPLACE-WITH-THE-CURRENCY-CODE-SUCH-AS-EUR" } })).rejects.toThrow(/currency is the three letters/);
    const unpriced = await go([month("m", "pipeline")], { open: [page([open(5, 11, 200, null), open(6, 11, 0, null, { value: null, currency: null })])] });
    expect(unpriced.items[0]).toMatchObject({ value: 200 });
    expect(unpriced.items[0].note).toMatch(/1 deal\(s\) have no value/);
    await expect(go([month("m", "pipeline")], { open: [page([], "more")] })).rejects.toThrow(/more deals than this template reads/);
    await expect(go([month("m", "pipeline")], { open: [{ json: { success: false } }] })).rejects.toThrow(/did not answer/);
    await expect(go([month("m", "closed")], { won: [page([won(1, 11, 5, "")])] })).rejects.toThrow(/without the time it was won/);
  });
  it("counts a deal that moves to another page once, and leaves out deleted deals and deals of another status", async () => {
    const r = await go([month("m", "closed")], { won: [page([WON[0], won(9, 11, 1, "2026-09-02T10:00:00Z", { is_deleted: true })], "abc"), page([WON[0], won(10, 11, 2, "2026-09-02T10:00:00Z", { status: "lost" })])] });
    expect(by(r)).toEqual({ m: 100 });
  });
  it("has no commit or best case, and the Settings hold no Metric list", () => {
    expect(JSON.stringify(nodeOf(wf, "Settings"))).not.toMatch(/commit|bestCase/);
  });
  it("pipeline-qtd leaves out open deals expected after the quarter or without a date; pipeline keeps them", async () => {
    const deals = [open(1, 11, 1, "2026-06-01"), open(2, 11, 10, "2026-09-30"), open(3, 11, 100, "2026-10-01"), open(4, 11, 1000, null)];
    const r = await go([month("pipe", "pipeline"), month("pipe-qtd", "pipeline-qtd")], { open: [page(deals)] });
    expect(by(r)).toEqual({ pipe: 1111, "pipe-qtd": 11 });
    expect(JSON.stringify(r.figures)).toContain("1 open deal(s) without an expected close date");
  });
});

// ---- Attio: quarterly figures as they stand now (Feed in State), stages named by the person, amounts converted in the workflow ----
const ST = { won: ["Won"], lost: ["Lost"], open: ["Lead", "Negotiation"] };
const ATTIO_OWNER_A = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
const ATTIO_OWNER_B = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb";
const adeal = (id: string, owner: string, stage: string, amount: number | null, code: string | null, extra: Param = {}, activeFrom?: string) => ({
  id: { record_id: id }, values: { name: [{ value: "SECRET deal" }], stage: [{ status: { title: stage }, ...(activeFrom ? { active_from: activeFrom } : {}) }], owner: [{ referenced_actor_type: "workspace-member", referenced_actor_id: owner }], ...(amount === null ? {} : { value: [{ currency_value: amount, currency_code: code }] }), ...extra },
});
const closes = (day: string) => ({ close_date: [{ value: day }] });
const apage = (data: unknown[]) => ({ json: { data } });
const fullPage = (n: number) => apage(Array.from({ length: n }, (_, i) => adeal("f" + i, ATTIO_OWNER_A, "Lead", 1, "EUR", closes("2026-11-01"))));
const money = (n: number, code = "EUR") => [{ currency_value: n, currency_code: code }];
/** On 19 Oct 2026. Worst, best and commit are attributes of the deal (worst_value, best_value, commit); an empty worst or best counts the deal's own value. Won: A 100 EUR (2 Oct) and 110 USD (3 Oct, rate 1.1: 100), B 1000 (18 Oct); outside: 30 Sep (this year only), 20 Oct (not yet closed).
 * Lost: A 40 on 10 Oct; 1 Sep is outside. Open: Lead 200 A (15 Nov, worst 150), Negotiation 330 USD B (31 Dec: 300, best 400, committed), Lead 400 B (1 Jan, next quarter, worst 350), Negotiation 70 B (1 Feb, next, best 90, committed), Lead 50 B without a date. */
const attio = (o: { won?: Item[]; lost?: Item[]; open?: Item[]; stages?: unknown[]; rates?: Param; st?: Param } = {}): Nodes => ({
  Stages: one({ stages: { ...ST, ...o.st } }),
  "Read stages": one({ data: o.stages ?? [{ title: "Lead" }, { title: "Negotiation" }, { title: "Won" }, { title: "Lost" }] }),
  "Read won deals": o.won ?? [apage([
    adeal("1", ATTIO_OWNER_A, "Won", 100, "EUR", closes("2026-10-02")), adeal("2", ATTIO_OWNER_A, "Won", 110, "USD", closes("2026-10-03")),
    adeal("3", ATTIO_OWNER_B, "Won", 1000, "EUR", closes("2026-10-18")), adeal("4", ATTIO_OWNER_B, "Won", 999, "EUR", closes("2026-09-30")), adeal("5", ATTIO_OWNER_B, "Won", 888, "EUR", closes("2026-10-20")),
  ])],
  "Read lost deals": o.lost ?? [apage([adeal("11", ATTIO_OWNER_A, "Lost", 40, "EUR", closes("2026-10-10")), adeal("12", ATTIO_OWNER_A, "Lost", 99, "EUR", closes("2026-09-01"))])],
  "Read open deals": o.open ?? [apage([
    adeal("6", ATTIO_OWNER_A, "Lead", 200, "EUR", { ...closes("2026-11-15"), worst_value: money(150) }), adeal("7", ATTIO_OWNER_B, "Negotiation", 330, "USD", { ...closes("2026-12-31"), best_value: money(440, "USD"), commit: [{ value: true }] }),
    adeal("8", ATTIO_OWNER_B, "Lead", 400, "EUR", { ...closes("2027-01-01"), worst_value: money(350) }), adeal("9", ATTIO_OWNER_B, "Lead", 50, "EUR", {}), adeal("10", ATTIO_OWNER_B, "Negotiation", 70, "EUR", { ...closes("2027-02-01"), best_value: money(90), commit: [{ value: true }] }),
  ])],
  "Read rates": one(o.rates ?? { base: "EUR", date: "2026-10-16", rates: { USD: 1.1 } }),
});
const ATTIO_FIGURES = ["closedWon", "closedLost", "pipeline", "commit", "worst", "best", "yearWon", "yearLost", "nextPipeline", "nextCommit", "nextWorst", "nextBest"];
const slugOf = (f: string) => f.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
const ATTIO_METRICS = Object.fromEntries(ATTIO_FIGURES.map((f) => [f + "Metric", slugOf(f)]));
const ATTIO_SETTINGS = { homeCurrency: "eur", closeDateAttribute: "close_date", commitAttribute: "commit", worstAttribute: "worst_value", bestAttribute: "best_value", ...ATTIO_METRICS };
const attioOverview = (o: { yearStart?: number; mode?: string; metrics?: Param[] } = {}) => one({ name: "CRM", update_mode: o.mode ?? "state", year_start_month: o.yearStart ?? 1, metrics: { items: o.metrics ?? [], next: null } });
const attioSettings = (o: Param = {}) => one({ ziffrUrl: "https://z.example", timeZone: "Europe/Berlin", ...ATTIO_SETTINGS, ...o });

/** The run after the reads: Period, Figures and the shared Shape values. */
async function attioFlow(reads: Nodes, o: { settings?: Param; owners?: Param[]; at?: string; mode?: string; yearStart?: number; metrics?: Param[] } = {}) {
  const wf = load("attio");
  const at = o.at ?? MID_QUARTER;
  const nodes: Nodes = { Settings: attioSettings(o.settings), "What is filled": attioOverview(o), Owners: one({ owners: o.owners ?? [] }), ...reads };
  nodes.Period = await run(wf, "Period", nodes, { at });
  const figures = await run(wf, "Figures", nodes, { at });
  const out = await run(wf, "Shape values", nodes, { input: figures, at });
  return {
    items: (out[0]?.json.items ?? []) as { metric: string; period: string; value: number }[],
    notes: (figures[0].json.skipped as { why: string }[]).map((n) => n.why).join(" | "),
    sent: out,
    period: nodes.Period[0].json,
  };
}
// A Metric can have a row for earlier quarters too (Closed won and lost): the latest period is the one that is running.
const byMetric = (r: { items: { metric: string; value: number; period?: string }[] }) => Object.fromEntries([...r.items].sort((a, b) => String(a.period ?? "").localeCompare(String(b.period ?? ""))).map((i) => [i.metric, i.value]));

describe("attio-forecast-feed.json: the quarter and the Fiscal Year", () => {
  const period = async (at: string, o: { zone?: string; yearStart?: number; mode?: string; metrics?: Param[] } = {}) =>
    (await run(load("attio"), "Period", { Settings: attioSettings({ timeZone: o.zone ?? "UTC" }), "What is filled": attioOverview(o), Owners: one({ owners: [] }) }, { at }))[0].json;

  it("is the quarter that is running, the next one and the year, for a year that starts in January", async () => {
    expect(await period(MID_QUARTER)).toMatchObject({ period: "2026-10-01", quarterFirst: "2026-10-01", quarterLast: "2026-12-31", nextFirst: "2027-01-01", nextLast: "2027-03-31", yearFirst: "2026-01-01", today: "2026-10-19" });
  });
  it("counts the quarters from the month the Fiscal Year starts in", async () => {
    expect(await period("2026-08-15T12:00:00Z", { yearStart: 4 })).toMatchObject({ quarterFirst: "2026-07-01", quarterLast: "2026-09-30", nextFirst: "2026-10-01", yearFirst: "2026-04-01" });
    expect(await period(MID_QUARTER, { yearStart: 2 })).toMatchObject({ quarterFirst: "2026-08-01", quarterLast: "2026-10-31", nextFirst: "2026-11-01", nextLast: "2027-01-31", yearFirst: "2026-02-01" });
    // the year began last calendar year
    expect(await period("2026-02-10T12:00:00Z", { yearStart: 10 })).toMatchObject({ quarterFirst: "2026-01-01", yearFirst: "2025-10-01", nextFirst: "2026-04-01" });
  });
  it("takes the first and the last day of a quarter, in the time zone of the Settings", async () => {
    expect(await period("2026-10-01T00:30:00Z")).toMatchObject({ quarterFirst: "2026-10-01" });
    expect(await period("2026-09-30T23:30:00Z")).toMatchObject({ quarterFirst: "2026-07-01", nextFirst: "2026-10-01" });
    expect(await period("2026-12-31T23:30:00Z")).toMatchObject({ quarterFirst: "2026-10-01", nextFirst: "2027-01-01" });
    // 23:30 UTC is already the new year in Berlin
    expect(await period("2026-12-31T23:30:00Z", { zone: "Europe/Berlin" })).toMatchObject({ quarterFirst: "2027-01-01", yearFirst: "2027-01-01", today: "2027-01-01" });
  });
  it("stops for a Feed that is not set to State, and for a Metric that is not quarterly or counts another quarter", async () => {
    await expect(period(MID_QUARTER, { mode: "events" })).rejects.toThrow(/not set to State/);
    await expect(period(MID_QUARTER, { metrics: [{ slug: "pipeline", period: "week", current: "2026-10-12", filled: [] }] })).rejects.toThrow(/pipeline is not quarterly/);
    await expect(period(MID_QUARTER, { metrics: [{ slug: "year-won", period: "quarter", current: "2026-10-01", filled: [] }] })).rejects.toThrow(/year-won is not yearly/);
    await expect(period(MID_QUARTER, { metrics: [{ slug: "pipeline", period: "quarter", current: "2026-07-01", filled: [] }] })).rejects.toThrow(/starting 2026-07-01, this run as starting 2026-10-01/);
    await expect(period(MID_QUARTER, { metrics: [{ slug: "other", period: "week", current: "2026-10-12", filled: [] }] })).resolves.toBeTruthy();
  });
});

describe("attio-forecast-feed.json", () => {
  const wf = load("attio");
  const run_ = (reads: Nodes, o: { settings?: Param; owners?: Param[]; at?: string; metrics?: Param[]; yearStart?: number } = {}) => attioFlow(reads, o);
  /** What n8n would send to Attio for one of the deal reads, with the Stages node's answer. */
  const SPAN = { yearFirst: "2026-01-01", today: "2026-12-15", quarterFirst: "2026-10-01", nextLast: "2027-03-31" };
  const asked = (name: string, st?: Param, close = "close_date") => JSON.parse(worked((nodeOf(wf, name).parameters as { jsonBody: string }).jsonBody, { ...attio({ st }), Period: one(SPAN), Settings: settings({ closeDateAttribute: close }) }));
  const dated = (stages: string[], from: string, to: string) => ({ filter: { $and: [{ $or: stages.map((stage) => ({ stage })) }, { close_date: { $gte: from } }, { close_date: { $lte: to } }] }, limit: 500, offset: 0 });
  it("only reads: stages with GET, deals with the query POST, rates with GET; the key in a credential, retried on a 429", () => {
    const http = crmReads(wf);
    expect(http.map((n) => n.name).sort()).toEqual(["Read Deals object", "Read lost deals", "Read open deals", "Read rates", "Read stages", "Read won deals"]);
    expect(nodeOf(wf, "Read Deals object").parameters).toMatchObject({ method: "GET", url: "https://api.attio.com/v2/objects/deals", genericAuthType: "httpHeaderAuth" });
    expect(nodeOf(wf, "Read stages").parameters).toMatchObject({ method: "GET", url: "https://api.attio.com/v2/objects/deals/attributes/stage/statuses", genericAuthType: "httpHeaderAuth" });
    for (const name of ["Read won deals", "Read lost deals", "Read open deals"]) {
      const n = nodeOf(wf, name) as N8nNode & { retryOnFail?: boolean };
      expect(n.parameters).toMatchObject({ method: "POST", url: "https://api.attio.com/v2/objects/deals/records/query", genericAuthType: "httpHeaderAuth" });
      expect(n.retryOnFail).toBe(true);
      expect(JSON.stringify(n.parameters.options)).toContain("$pageCount * 500");
      expect(JSON.stringify(n.parameters.options)).toContain('"maxRequests":100');
    }
    // The three reads start together from "Check stages" and each fills its own input of "Deals read", which waits for all three.
    expect(wf.connections["Check stages"].main[0].map((c) => c.node)).toEqual(["Read won deals", "Read lost deals", "Read open deals"]);
    expect(["Read won deals", "Read lost deals", "Read open deals"].map((n) => wf.connections[n].main[0][0])).toEqual([0, 1, 2].map((index) => ({ node: "Deals read", type: "main", index })));
    expect(nodeOf(wf, "Read rates").parameters).toMatchObject({ method: "GET", url: "https://api.frankfurter.dev/v1/latest", authentication: "none" });
    expect(nodeOf(wf, "Read rates").onError).toBe("continueRegularOutput");
    expect(JSON.stringify(wf)).not.toMatch(/n8n-nodes-attio/);
  });
  it("asks for the deals of the stages in the Stages node, nothing built from other text; an empty list asks for one deal it ignores", () => {
    // Only deals closing in the span the figures need, a day wider each side (the Figures node checks the exact span): this Fiscal Year up to today for won and lost, this and next quarter for open.
    expect(asked("Read won deals")).toEqual(dated(["Won"], "2025-12-31", "2026-12-16"));
    expect(asked("Read lost deals")).toEqual(dated(["Lost"], "2025-12-31", "2026-12-16"));
    expect(asked("Read open deals")).toEqual(dated(["Lead", "Negotiation"], "2026-09-30", "2027-04-01"));
    // No close date attribute named (or one that is not a slug): the stages alone, as before; nothing is built from other text.
    expect(asked("Read won deals", undefined, "")).toEqual({ filter: { $or: [{ stage: "Won" }] }, limit: 500, offset: 0 });
    expect(asked("Read won deals", undefined, "x\"}, {$or")).toEqual({ filter: { $or: [{ stage: "Won" }] }, limit: 500, offset: 0 });
    expect(asked("Read lost deals", { lost: [] })).toEqual({ limit: 1, offset: 0 });
  });
  it("counts the deals and tells the sales cycle (close day minus the day Attio made the deal): average and median, won and lost, quarter and year", async () => {
    const made = (d: ReturnType<typeof adeal>, at?: string) => (at ? { ...d, created_at: at } : d);
    const slugs = Object.fromEntries(["pipelineDeals", "commitDeals", "nextPipelineDeals", "nextCommitDeals", "closedWonDeals", "closedLostDeals", "yearWonDeals", "yearLostDeals", "closedWonCycleAvg", "closedWonCycleMedian", "closedLostCycleAvg", "closedLostCycleMedian", "yearWonCycleAvg", "yearWonCycleMedian", "yearLostCycleAvg", "yearLostCycleMedian"].map((f) => [f + "Metric", "n-" + f.toLowerCase()]));
    const won = apage([
      made(adeal("w1", ATTIO_OWNER_A, "Won", 100, "EUR", closes("2026-10-02")), "2026-09-20T10:00:00.000Z"), // 12 days
      made(adeal("w2", ATTIO_OWNER_A, "Won", 100, "EUR", closes("2026-10-18")), "2026-09-02T23:30:00.000Z"), // 46 days
      made(adeal("w3", ATTIO_OWNER_B, "Won", 100, "EUR", closes("2026-10-12")), "2026-10-10T08:00:00.000Z"), // 2 days
      made(adeal("w4", ATTIO_OWNER_B, "Won", 100, "EUR", closes("2026-09-30")), "2026-09-01T08:00:00.000Z"), // 29 days, third quarter
    ]);
    const lost = apage([
      made(adeal("l1", ATTIO_OWNER_A, "Lost", 40, "EUR", closes("2026-10-11")), "2026-10-01T08:00:00.000Z"), // 10 days
      adeal("l2", ATTIO_OWNER_A, "Lost", 60, "EUR", closes("2026-10-12")), // no creation time: counted, no days
    ]);
    const r = await run_(attio({ won: [won], lost: [lost] }), { settings: slugs });
    const at = (metric: string, period: string) => r.items.find((i) => i.metric === metric && i.period === period)?.value;
    expect(byMetric(r)).toMatchObject({
      "n-pipelinedeals": 2, "n-commitdeals": 1, "n-nextpipelinedeals": 2, "n-nextcommitdeals": 1,
      "n-closedwondeals": 3, "n-closedlostdeals": 2, "n-yearwondeals": 4, "n-yearlostdeals": 2,
      "n-closedwoncycleavg": 20, "n-closedwoncyclemedian": 12, "n-closedlostcycleavg": 10, "n-closedlostcyclemedian": 10,
      "n-yearwoncycleavg": 22.3, "n-yearwoncyclemedian": 20.5, "n-yearlostcycleavg": 10, "n-yearlostcyclemedian": 10,
    });
    // The third quarter is kept too, as its own row of the same Metrics.
    expect(at("n-closedwondeals", "2026-07-01")).toBe(1);
    expect(at("n-closedwoncycleavg", "2026-07-01")).toBe(29);
    // A quarter with no closed deal has no sales cycle to send (not 0).
    expect(at("n-closedwoncycleavg", "2026-01-01")).toBeUndefined();
    expect(at("n-closedwondeals", "2026-01-01")).toBe(0);
    expect(r.notes).toContain("1 closed deal(s) have no usable creation time");
  });
  it("tells how much of the won amount was committed (the commit flag the deal had when it was won), for every quarter", async () => {
    const won = apage([
      adeal("k1", ATTIO_OWNER_A, "Won", 100, "EUR", { ...closes("2026-10-02"), commit: [{ value: true }] }),
      adeal("k2", ATTIO_OWNER_A, "Won", 250, "EUR", closes("2026-10-18")),
      adeal("k3", ATTIO_OWNER_B, "Won", 40, "EUR", { ...closes("2026-09-30"), commit: [{ value: true }] }),
    ]);
    const r = await run_(attio({ won: [won] }), { settings: { closedWonCommitMetric: "n-wonc" } });
    const at = (period: string) => r.items.find((i) => i.metric === "n-wonc" && i.period === period)?.value;
    expect(at("2026-10-01")).toBe(100); // the quarter running: only k1 was committed
    expect(at("2026-07-01")).toBe(40); // an earlier quarter is sent too
  });
  it("tells the sales cycle from the Created on attribute when the deal has one, else from the time Attio made it", async () => {
    const won = apage([
      { ...adeal("c1", ATTIO_OWNER_A, "Won", 100, "EUR", { ...closes("2026-10-12"), created_on: [{ value: "2026-09-30" }] }), created_at: "2026-10-10T08:00:00.000Z" }, // 12 days by the field (2 by the record)
      { ...adeal("c2", ATTIO_OWNER_A, "Won", 100, "EUR", closes("2026-10-12")), created_at: "2026-10-05T08:00:00.000Z" }, // no field: 7 days by the record
    ]);
    const settingsWith = (created: string) => ({ closedWonCycleAvgMetric: "n-cavg", closedWonCycleMedianMetric: "n-cmed", createdDateAttribute: created });
    expect(byMetric(await run_(attio({ won: [won] }), { settings: settingsWith("created_on") }))).toMatchObject({ "n-cavg": 9.5, "n-cmed": 9.5 });
    // Not named: the time Attio made the deal, as before (2 and 7 days).
    expect(byMetric(await run_(attio({ won: [won] }), { settings: settingsWith("") }))).toMatchObject({ "n-cavg": 4.5, "n-cmed": 4.5 });
  });
  it("adds up every figure in the home currency with the rate of the day, filed under the quarter (the year under the year)", async () => {
    const r = await run_(attio());
    expect(byMetric(r)).toEqual({
      "closed-won": 1200, "closed-lost": 40, pipeline: 500,
      // commit: the value of the committed deals only, a plain sum; worst and best: the deal's own worst or best value, its own value where empty
      commit: 300, worst: 150 + 300, best: 200 + 400,
      "year-won": 1200 + 999, "year-lost": 40 + 99,
      "next-pipeline": 470, "next-commit": 70, "next-worst": 350 + 70, "next-best": 400 + 90,
    });
    const filed = Object.fromEntries(r.items.filter((i) => i.metric.startsWith("year")).map((i) => [i.metric, i.period]));
    expect(filed).toEqual({ "year-won": "2026-01-01", "year-lost": "2026-01-01" });
    // Won and lost also go out for the earlier quarters of the Fiscal Year: 999 won on 30 Sep, 99 lost on 1 Sep, each under the quarter's first day
    expect(r.items).toEqual(expect.arrayContaining([{ metric: "closed-won", period: "2026-07-01", value: 999 }, { metric: "closed-lost", period: "2026-07-01", value: 99 }]));
    expect(r.notes).toMatch(/Rates used \(European Central Bank, 2026-10-16\): 1 EUR = 1.1 USD/);
    expect(r.notes).toMatch(/1 open deal\(s\) have no date in close_date/);
    expect(JSON.stringify(r.items)).not.toMatch(/SECRET|aaaaaaaa/);
  });
  it("sends the same again on a later run, and replaces what changed (the State Feed keeps the newest)", async () => {
    const meta = [{ slug: "pipeline", period: "quarter", current: "2026-10-01", filled: ["2026-10-01"] }];
    const first = await run_(attio(), { metrics: meta });
    expect(await run_(attio(), { metrics: meta })).toMatchObject({ items: first.items });
    expect(byMetric(first).pipeline).toBe(500); // an already filled quarter is sent again
    const later = await run_(attio({ open: [apage([adeal("6", ATTIO_OWNER_A, "Lead", 260, "EUR", closes("2026-11-15"))])] }), { metrics: meta });
    expect(byMetric(later).pipeline).toBe(260);
    // a day in the next quarter files under the new quarter
    expect((await run_(attio(), { at: "2027-01-02T12:00:00Z" })).items.every((i) => i.metric === "year-closed" || i.period === "2027-01-01")).toBe(true);
  });
  it("counts closed deals up to now only, and the year from the Fiscal Year's first day", async () => {
    const won = [apage([adeal("1", ATTIO_OWNER_A, "Won", 5, "EUR", closes("2026-10-19")), adeal("2", ATTIO_OWNER_A, "Won", 7, "EUR", closes("2026-10-20")), adeal("3", ATTIO_OWNER_A, "Won", 11, "EUR", closes("2026-03-31")), adeal("4", ATTIO_OWNER_A, "Won", 13, "EUR", closes("2025-12-31"))])];
    const r = byMetric(await run_(attio({ won })));
    expect(r["closed-won"]).toBe(5);
    expect(r["year-won"]).toBe(5 + 11);
    // a Fiscal Year that started in April
    expect(byMetric(await run_(attio({ won }), { yearStart: 4 }))["year-won"]).toBe(5);
  });
  it("sends the lost deals of the quarter and needs lost stages when a Metric is named for them", async () => {
    expect(byMetric(await run_(attio())) ["closed-lost"]).toBe(40);
    expect(byMetric(await run_(attio(), { settings: { closedLostMetric: "" } }))).not.toHaveProperty("closed-lost");
  });
  it("counts the deal's own value for a worst or best case that is empty, says how many, and uses a 0 as it is", async () => {
    const plain = [apage([adeal("6", ATTIO_OWNER_A, "Lead", 200, "EUR", closes("2026-11-15")), adeal("7", ATTIO_OWNER_B, "Negotiation", 300, "EUR", { ...closes("2026-12-31"), worst_value: money(0) })])];
    const r = await run_(attio({ open: plain }));
    expect(byMetric(r)).toMatchObject({ pipeline: 500, worst: 200, best: 500, commit: 0 });
    expect(r.notes).toMatch(/Worst case: 1 of 2 deal\(s\) closing .* had no worst_value and counted its value/);
    expect(r.notes).toMatch(/Best case: 2 of 2 deal\(s\) closing .* had no best_value and counted its value/);
  });
  it("sends only the figures that have a slug", async () => {
    const r = await run_(attio(), { settings: Object.fromEntries(ATTIO_FIGURES.map((f) => [f + "Metric", f === "pipeline" ? "pipeline" : "REPLACE-WITH-X-OR-LEAVE-TO-SKIP"])) });
    expect(byMetric(r)).toEqual({ pipeline: 500 });
    await expect(run_(attio(), { settings: Object.fromEntries(ATTIO_FIGURES.map((f) => [f + "Metric", ""])) })).rejects.toThrow(/at least one Metric/);
  });
  it("files next quarter's open deals under the current quarter, without a closed part, and only with a close date attribute", async () => {
    const r = await run_(attio(), { settings: { commitMetric: "", bestMetric: "", worstMetric: "", nextCommitMetric: "", nextBestMetric: "", nextWorstMetric: "" } });
    expect(byMetric(r)["next-pipeline"]).toBe(470); // 400 + 70 + nothing closed
    expect(r.items.find((i) => i.metric === "next-pipeline")?.period).toBe("2026-10-01");
    const stamped = [apage([adeal("1", ATTIO_OWNER_A, "Won", 100, "EUR", {}, "2026-10-02T10:00:00.000000000Z")])];
    const no = await run_(attio({ won: stamped, lost: [apage([])] }), { settings: { closeDateAttribute: "" } });
    expect(Object.keys(byMetric(no)).filter((m) => m.startsWith("next-"))).toEqual([]);
    expect(no.notes).toMatch(/close date attribute/);
    expect(byMetric(no).pipeline).toBe(200 + 300 + 400 + 50 + 70); // without a date every open deal is in this quarter's pipeline
  });
  it("sends nothing when Attio showed no deal at all, and 0 when deals exist that add to nothing", async () => {
    await expect(run_(attio({ won: [apage([])], lost: [apage([])], open: [apage([])] }))).rejects.toThrow(/no deal at all/);
    const zero = await run_(attio({ won: [apage([])], lost: [apage([])], open: [apage([adeal("6", ATTIO_OWNER_A, "Lead", 5, "EUR", closes("2027-05-01"))])] }));
    expect(byMetric(zero)).toMatchObject({ "closed-won": 0, pipeline: 0, "next-pipeline": 0 });
  });
  it("maps the figures of each salesperson from the Owners node", async () => {
    const r = await run_(attio(), { owners: [{ owner: ATTIO_OWNER_A, closedWon: "won-ana", closedLost: "lost-ana", pipeline: "pipe-ana", nextPipeline: "next-ana", yearWon: "year-ana" }, { owner: ATTIO_OWNER_B, closedWon: "won-ben", commit: "commit-ben" }] });
    expect(byMetric(r)).toMatchObject({ "won-ana": 200, "lost-ana": 40, "pipe-ana": 200, "next-ana": 0, "year-ana": 200, "won-ben": 1000, "commit-ben": 300, "closed-won": 1200 });
    expect(r.items.find((i) => i.metric === "year-ana")?.period).toBe("2026-01-01");
    await expect(run_(attio(), { owners: [{ owner: ATTIO_OWNER_A, closedWon: "closed-won" }] })).rejects.toThrow(/named twice/);
    await expect(run_(attio(), { owners: [{ owner: ATTIO_OWNER_A, closed: "x" }] })).rejects.toThrow(/is not known/);
  });
  it("asks Frankfurter only for the currencies of deals that count", async () => {
    const nodes = attio();
    nodes.Settings = attioSettings();
    nodes["What is filled"] = attioOverview();
    nodes.Owners = one({ owners: [] });
    nodes.Period = await run(wf, "Period", nodes, { at: MID_QUARTER });
    expect((await run(wf, "Currencies", nodes, { at: MID_QUARTER }))[0].json).toEqual({ base: "EUR", symbols: "USD" });
    const none = { won: [apage([adeal("1", ATTIO_OWNER_A, "Won", 5, "EUR", closes("2026-10-02"))])], lost: [apage([])], open: [apage([adeal("2", ATTIO_OWNER_A, "Lead", 5, "GBP", closes("2028-05-02"))])] };
    expect(await run_(attio({ rates: {}, ...none }))).toBeTruthy(); // nothing to convert: no rate needed
  });
  it("stops, sending nothing, for a deal with no currency or a currency with no rate", async () => {
    await expect(run_(attio({ won: [apage([adeal("1", ATTIO_OWNER_A, "Won", 5, null, closes("2026-10-02"))])] }))).rejects.toThrow(/no currency_code/);
    await expect(run_(attio({ rates: { base: "EUR", rates: {} } }))).rejects.toThrow(/No exchange rate for USD/);
    await expect(run_(attio({ rates: { error: "unreachable" } }))).rejects.toThrow(/No exchange rate for USD/);
  });
  it("counts without a close date attribute by when the stage became won, and says what that means", async () => {
    const won = [apage([adeal("1", ATTIO_OWNER_A, "Won", 100, "EUR", {}, "2026-10-02T10:00:00.000000000Z"), adeal("2", ATTIO_OWNER_A, "Won", 7, "EUR", {}, "2026-09-30T10:00:00.000000000Z")])];
    const r = await run_(attio({ won, lost: [apage([])] }), { settings: { closeDateAttribute: "" } });
    expect(byMetric(r)["closed-won"]).toBe(100);
    expect(r.notes).toMatch(/closeDateAttribute is empty/);
    await expect(run_(attio({ won: [apage([adeal("1", ATTIO_OWNER_A, "Won", 100, "EUR", {})])], lost: [apage([])] }), { settings: { closeDateAttribute: "" } })).rejects.toThrow(/cannot be worked out/);
  });
  it("counts instants in the time zone: a close date with a time of day on the first evening of the quarter", async () => {
    const stamp = (at: string) => apage([adeal("1", ATTIO_OWNER_A, "Won", 5, "EUR", { close_date: [{ value: at }] })]);
    // 1 October 00:30 in Berlin is 30 September 22:30 UTC
    expect(byMetric(await run_(attio({ won: [stamp("2026-09-30T22:30:00Z")] })))["closed-won"]).toBe(5);
    expect(byMetric(await run_(attio({ won: [stamp("2026-09-30T21:30:00Z")] })))["closed-won"]).toBe(0);
  });
  it("stops when a stage you named is not Attio's, listing the stages it has", async () => {
    const check = (st: Param, stages?: unknown[], settings: Param = {}, feed: Param[] = []) => run(wf, "Check stages", { ...attio({ st, stages }), Settings: attioSettings(settings), Owners: one({ owners: [] }), Period: one({ feed }) });
    await expect(check({ open: ["Lead", "Negociation"] })).rejects.toThrow(/“Negociation”.*It has: “Lead”, “Negotiation”, “Won”, “Lost”/);
    await expect(check({})).resolves.toBeTruthy();
    // A figure a Feed Metric carries is checked like one of the Settings (the Period node has already left out one that needs an unset attribute), but a lost figure of the Feed with no lost stage never stops the run.
    await expect(check({}, undefined, { commitAttribute: "" }, [{ slug: "c", figure: "commit", owner: "" }])).rejects.toThrow(/commitAttribute is not set/);
    await expect(check({ lost: [] }, undefined, { closedLostMetric: "", yearLostMetric: "" }, [{ slug: "l", figure: "closedLost", owner: "" }])).resolves.toBeTruthy();
    await expect(check({ won: ["Lead"] })).rejects.toThrow(/both won and open/);
    await expect(check({ lost: ["Won"] })).rejects.toThrow(/won and lost/);
    // commit, worst and best are attributes of the deal now: a Metric for one needs its attribute named in the Settings
    await expect(check({}, undefined, { commitAttribute: "" })).rejects.toThrow(/commitAttribute is not set/);
    await expect(check({}, undefined, { worstAttribute: "" })).rejects.toThrow(/worstAttribute is not set/);
    await expect(check({}, undefined, { bestAttribute: "REPLACE-WITH-THE-BEST-CASE-VALUE-ATTRIBUTE-OR-LEAVE-TO-SKIP" })).rejects.toThrow(/bestAttribute is not set/);
    await expect(check({}, undefined, { commitAttribute: "", commitMetric: "", nextCommitMetric: "" })).resolves.toBeTruthy();
    await expect(check({ lost: [] })).rejects.toThrow(/lost/);
    await expect(check({ lost: [] }, undefined, { closedLostMetric: "", yearLostMetric: "" })).resolves.toBeTruthy();
    await expect(run(wf, "Check stages", { ...attio({ stages: [] }), Stages: one({ stages: ST }), Settings: attioSettings(), Owners: one({ owners: [] }) })).rejects.toThrow(/does not have/);
  });
  it("reads every page, and fails when the last page is still full", async () => {
    const two = [fullPage(500), apage([adeal("x1", ATTIO_OWNER_A, "Lead", 1, "EUR", closes("2026-11-01"))])];
    expect(byMetric(await run_(attio({ open: two }))).pipeline).toBe(501);
    await expect(run_(attio({ open: [fullPage(500)] }))).rejects.toThrow(/more deals than this template reads/);
    await expect(run_(attio({ open: [{ json: { error: "x" } }] }))).rejects.toThrow(/did not answer/);
  });
  it("needs a home currency and a sound attribute slug", async () => {
    await expect(run_(attio(), { settings: { homeCurrency: "REPLACE-WITH-THE-HOME-CURRENCY-SUCH-AS-EUR" } })).rejects.toThrow(/homeCurrency/);
    await expect(run_(attio(), { settings: { closeDateAttribute: "close date" } })).rejects.toThrow(/closeDateAttribute/);
  });
});

// ---- Attio near-time updates: a webhook delivery starts the same full read after a pause ----
describe("attio-forecast-feed.json: near-time updates by Attio's webhook", () => {
  const wf = load("attio");
  const SECRET = "whsec-test-secret";
  const DEALS = "dddddddd-0000-4000-8000-dddddddddddd";
  const body = (events: Param[]) => JSON.stringify({ webhook_id: "w1", events });
  const ev = (event_type: string, object_id: string) => ({ event_type, id: { workspace_id: "ws", object_id, record_id: "r1", attribute_id: null }, actor: { type: "workspace-member", id: "a" } });
  const sign = (raw: string, secret = SECRET) => createHmac("sha256", secret).update(raw).digest("hex");
  /** A Code node of the webhook path, run as n8n runs it: with no module to require, the raw body as binary data, and the workflow's static data. */
  async function go(name: string, o: { raw?: string; headers?: Record<string, string>; settings?: Param; nodes?: Nodes; state?: Param; at?: string }) {
    const raw = o.raw ?? body([]);
    const nodes: Nodes = { Settings: settings({ attioWebhookSecret: SECRET, ...o.settings }), ...o.nodes };
    const state = o.state ?? {};
    const input = [{ json: { headers: o.headers ?? {}, body: {} } }];
    const sandbox = { Buffer, TextEncoder, $: (n: string) => ({ first: () => nodes[n][0] }), $input: { first: () => input[0], all: () => input }, $getWorkflowStaticData: () => state, Date: clockAt(o.at ?? MONDAY) };
    const fn = vm.runInNewContext(`(async function(){${nodeOf(wf, name).parameters.jsCode}})`, sandbox) as () => Promise<Item[]>;
    return { out: await fn.call({ helpers: { getBinaryDataBuffer: async () => Buffer.from(raw, "utf8") } }), state };
  }
  const verify = (raw: string, headers: Record<string, string>, settings?: Param) => go("Verify Attio event", { raw, headers, settings });
  const pick = (events: Param[], o: { settings?: Param; state?: Param; at?: string; deals?: Param } = {}) =>
    go("Pick Deals events", { ...o, nodes: { "Read Deals object": one(o.deals ?? { data: { id: { object_id: DEALS }, api_slug: "deals" } }), "Verify Attio event": one({ events }) } });

  it("answers Attio at once and reads only: a POST webhook with the raw body, then the regular path joins after a wait", () => {
    expect(nodeOf(wf, "Attio update")).toMatchObject({ type: "n8n-nodes-base.webhook", parameters: { httpMethod: "POST", responseMode: "onReceived", options: { rawBody: true } } });
    expect(String(nodeOf(wf, "Attio update").parameters.path)).toMatch(/REPLACE-WITH-/);
    const to = (n: string) => wf.connections[n].main.map((o) => o.map((l) => l.node));
    expect(to("Attio update")).toEqual([["Settings"]]);
    expect(to("Settings")).toEqual([["Is scheduled run"]]);
    expect(to("Is scheduled run")).toEqual([["What is filled"], ["Verify Attio event"]]);
    expect(to("Wait for more changes")).toEqual([["What is filled"]]);
    expect(nodeOf(wf, "Wait for more changes").parameters).toMatchObject({ unit: "seconds", amount: "={{ $json.waitSeconds }}" });
    expect(nodeOf(wf, "Settings").parameters.assignments).toMatchObject({ assignments: expect.arrayContaining([expect.objectContaining({ name: "attioWebhookSecret" }), expect.objectContaining({ name: "updateDelaySeconds" })]) });
  });
  it("accepts a delivery with the right signature, in either header, and keeps only kinds and object ids", async () => {
    const raw = body([ev("record.updated", DEALS), ev("record.deleted", "other"), ev("note.created", DEALS)]);
    const want = { events: [{ event_type: "record.updated", object_id: DEALS }, { event_type: "record.deleted", object_id: "other" }] };
    expect((await verify(raw, { "Attio-Signature": sign(raw) })).out[0].json).toEqual(want);
    expect((await verify(raw, { "x-attio-signature": sign(raw).toUpperCase() })).out[0].json).toEqual(want);
  });
  it("checks the signature with no module: the node source has no require(, and the check runs in a sandbox that has none", () => {
    expect(String(nodeOf(wf, "Verify Attio event").parameters.jsCode)).not.toMatch(/require\(/);
  });
  it("rejects a wrong, altered, empty or missing signature, and a missing secret", async () => {
    const raw = body([ev("record.updated", DEALS)]);
    await expect(verify(raw, { "Attio-Signature": sign(raw, "other-secret") })).rejects.toThrow(/signature/);
    await expect(verify(raw + " ", { "Attio-Signature": sign(raw) })).rejects.toThrow(/signature/);
    await expect(verify(raw, { "Attio-Signature": "abc" })).rejects.toThrow(/signature/);
    await expect(verify(raw, {})).rejects.toThrow(/signature/);
    await expect(verify(raw, { "Attio-Signature": sign(raw, "") }, { attioWebhookSecret: "" })).rejects.toThrow(/attioWebhookSecret/);
    await expect(verify(raw, { "Attio-Signature": sign(raw) }, { attioWebhookSecret: "REPLACE-WITH-THE-ATTIO-WEBHOOK-SECRET-OR-LEAVE-TO-SKIP-NEAR-TIME-UPDATES" })).rejects.toThrow(/attioWebhookSecret/);
  });
  it("takes an array of events, and drops a signed delivery with nothing about records", async () => {
    const raw = body([ev("record.created", "x"), ev("record.merged", DEALS)]);
    expect(((await verify(raw, { "attio-signature": sign(raw) })).out[0].json.events as unknown[]).length).toBe(2);
    const none = body([ev("list-entry.created", DEALS)]);
    expect((await verify(none, { "attio-signature": sign(none) })).out).toEqual([]);
    const junk = "not json";
    expect((await verify(junk, { "attio-signature": sign(junk) })).out).toEqual([]);
  });
  it("ignores events of other objects, and starts a wait for any of the four record events on Deals", async () => {
    expect((await pick([{ event_type: "record.updated", object_id: "people" }])).out).toEqual([]);
    for (const kind of ["record.created", "record.updated", "record.deleted", "record.merged"]) expect((await pick([{ event_type: kind, object_id: DEALS }])).out[0].json).toEqual({ waitSeconds: 60 });
    // one Deals event among others, in an array
    expect((await pick([{ event_type: "record.updated", object_id: "people" }, { event_type: "record.updated", object_id: DEALS }])).out).toHaveLength(1);
    await expect(pick([{ event_type: "record.updated", object_id: DEALS }], { deals: { error: "x" } })).rejects.toThrow(/Deals object/);
  });
  it("takes the delay from the Settings: 60 as shipped, from 10 to 300, plain message otherwise", async () => {
    const e = [{ event_type: "record.updated", object_id: DEALS }];
    const wait = async (v: string) => (await pick(e, { settings: { updateDelaySeconds: v } })).out[0]?.json.waitSeconds;
    expect(await wait("REPLACE-WITH-SECONDS-TO-WAIT-AFTER-A-CHANGE-OR-LEAVE-TO-USE-60")).toBe(60);
    expect(await wait("")).toBe(60);
    expect(await wait("10")).toBe(10);
    expect(await wait(" 120 ")).toBe(120);
    for (const bad of ["9", "0", "-5", "abc", "1.5", "301", "10s"]) await expect(wait(bad), bad).rejects.toThrow(/updateDelaySeconds is the seconds to wait.*10 to 300/);
  });
  it("collapses a burst into one run, lets the next one start when the lock is released or has expired", async () => {
    const e = [{ event_type: "record.updated", object_id: DEALS }];
    const state: Param = {};
    expect((await pick(e, { state, at: "2026-10-05T12:00:00Z" })).out).toHaveLength(1);
    expect((await pick(e, { state, at: "2026-10-05T12:00:05Z" })).out).toEqual([]);
    expect((await pick(e, { state, at: "2026-10-05T12:09:59Z" })).out).toEqual([]);
    // the lock of a run that died expires after 10 minutes
    expect((await pick(e, { state, at: "2026-10-05T12:10:01Z" })).out).toHaveLength(1);
    // a finished run frees it
    const sandboxState: Param = { attioRun: { at: Date.parse("2026-10-05T12:10:01Z") } };
    await go("Release the lock", { state: sandboxState });
    expect(sandboxState.attioRun).toBeUndefined();
    expect((await pick(e, { state: sandboxState, at: "2026-10-05T12:10:02Z" })).out).toHaveLength(1);
  });
  it("sends no key and no deal into the document: the secret is a placeholder", () => {
    expect(JSON.stringify(wf)).not.toMatch(/whsec|Bearer [A-Za-z0-9]/);
  });
});

describe("zoho-forecast-feed.json (the figure table pattern, spec 0130)", () => {
  const wf = load("zoho");
  const SETTINGS = { ziffrUrl: "https://z.example", timeZone: "UTC", zohoApiDomain: "https://www.zohoapis.eu", currency: "", wonStages: "", lostStages: "", closedMetric: "", pipelineMetric: "" };
  const TODAY = "2026-10-05T12:00:00Z"; // Monday: September and the third quarter have ended
  const month = (slug: string, figure?: string, extra: Param = {}) => ({ slug, period: "month", current: "2026-10-01", filled: [], ...(figure === undefined ? {} : { figure }), ...extra });
  const quarter = (slug: string, figure?: string) => ({ slug, period: "quarter", current: "2026-10-01", filled: [], ...(figure === undefined ? {} : { figure }) });
  /** The default answers: Zoho groups by owner; the owner comes as an object with an id, or as the id alone. */
  const WON = { data: [zt({ id: "11", name: "SECRET Ana" }, 150.25), zt("22", 1000)], info: { count: 2, more_records: false } };
  const OPEN = { data: [zt("11", 200), zt({ id: "22" }, 700, { "COUNT(Amount)": 1 })], info: { count: 2, more_records: false } };
  /** The whole run after the schedule: Pick periods, Questions, one answer for each question, Figures and the shared Shape values. */
  async function go(metrics: Param[], o: { settings?: Param; owners?: Param[]; at?: string; answer?: (q: { key: string; query: string }) => Param } = {}) {
    const at = o.at ?? TODAY;
    const nodes: Nodes = { Settings: one({ ...SETTINGS, ...o.settings }), "What is filled": one({ name: "CRM", year_start_month: 1, metrics: { items: metrics, next: null } }), Owners: one({ owners: o.owners ?? [] }) };
    nodes["Pick periods"] = await run(wf, "Pick periods", nodes, { at });
    nodes.Questions = await run(wf, "Questions", nodes, { at });
    const answer = o.answer ?? ((q) => (q.key === "open" ? OPEN : WON));
    nodes["Read totals"] = nodes.Questions.map((i) => ({ json: answer(i.json as { key: string; query: string }) }));
    const figures = await run(wf, "Figures", nodes, { at });
    const out = figures.length ? await run(wf, "Shape values", nodes, { input: figures, at }) : [];
    return { picked: nodes["Pick periods"][0].json as { skipped: { metric: string; why: string }[] }, questions: nodes.Questions.map((i) => i.json as { key: string; query: string; idle?: boolean }), figures, items: (out[0]?.json.items ?? []) as { metric: string; period: string; value: number; note?: string }[], sent: out };
  }
  const by = (r: { items: { metric: string; value: number }[] }) => Object.fromEntries(r.items.map((i) => [i.metric, i.value]));

  it("runs every day, and only reads: one COQL POST to the data centre of the Settings, once for each question, retried", () => {
    const trigger = wf.nodes.find((n) => n.type === "n8n-nodes-base.scheduleTrigger")!;
    expect(trigger.parameters).toEqual({ rule: { interval: [{ triggerAtHour: 9 }] } });
    expect(crmReads(wf).map((n) => n.name)).toEqual(["Read totals"]);
    const n = crmReads(wf)[0];
    expect(n.parameters).toMatchObject({ method: "POST", nodeCredentialType: "zohoOAuth2Api" });
    expect(String(n.parameters.url)).toContain("/crm/v7/coql");
    expect(worked(n.parameters.url, { Settings: one({ zohoApiDomain: "https://www.zohoapis.eu/" }) })).toBe("https://www.zohoapis.eu/crm/v7/coql");
    expect(worked(n.parameters.url, { Settings: one({ zohoApiDomain: "https://evil.example" }) })).toBe("/crm/v7/coql");
    expect((n as N8nNode & { retryOnFail?: boolean }).retryOnFail).toBe(true);
    expect(wf.connections["Pick periods"].main[0][0].node).toBe("Questions");
    expect(wf.connections.Questions.main[0][0].node).toBe("Read totals");
    expect(wf.connections["Read totals"].main[0][0].node).toBe("Figures");
  });
  it("asks Zoho for the days of the ended period, grouped by owner, with checked stage names, and the open pipeline as it stands", async () => {
    const r = await go([month("m", "closed"), month("p", "pipeline")]);
    expect(r.questions.find((q) => q.key.startsWith("won"))!.query).toBe("select Owner, SUM(Amount), COUNT(Amount) from Deals where (Stage in ('Closed Won')) and (Closing_Date between '2026-09-01' and '2026-09-30') group by Owner");
    expect(r.questions.find((q) => q.key === "open")!.query).toContain("Stage not in ('Closed Won', 'Closed Lost', 'Closed Lost to Competition')");
    expect((await go([month("m", "closed")], { settings: { currency: "usd", wonStages: "Won, Signed" }, answer: () => ({ data: [zt("11", 7, { Currency: "USD" })] }) })).questions[0].query).toContain("select Owner, Currency, SUM(Amount)");
    await expect(go([month("m", "closed")], { settings: { wonStages: "x') or (1=1" } })).rejects.toThrow(/stage names/);
    await expect(go([month("m", "closed")], { settings: { currency: "EURO" } })).rejects.toThrow(/three letters/);
  });
  it("fills a month and a quarter in one run, each for its own ended period, and asks one question for what Metrics share", async () => {
    const r = await go([month("won-month", "closed"), quarter("won-quarter", "closed"), month("won-ana", "closed:owner=11"), quarter("pipe-quarter", "pipeline")]);
    expect(r.questions.map((q) => q.key).sort()).toEqual(["open", "won|2026-07-01|2026-09-30", "won|2026-09-01|2026-09-30"]);
    expect(r.items.map((i) => [i.metric, i.period, i.value])).toEqual([
      ["won-month", "2026-09-01", 1150.25], ["won-quarter", "2026-07-01", 1150.25], ["won-ana", "2026-09-01", 150.25], ["pipe-quarter", "2026-07-01", 900],
    ]);
    expect(JSON.stringify(r.sent)).not.toMatch(/SECRET/);
  });
  it("files the open pipeline of an ended period with a note that says it is approximate once the closing days are over, and none inside them", async () => {
    const late = (await go([month("p", "pipeline")])).items[0];
    expect(late).toMatchObject({ metric: "p", period: "2026-09-01", value: 900 });
    expect(late.note).toMatch(/pproximate/);
    expect((await go([month("p", "pipeline")], { at: "2026-10-02T12:00:00Z" })).items[0].note).toBeUndefined();
    // Closed deals are read for the ended period itself, so they are exact whenever they are read.
    expect((await go([month("c", "closed")])).items[0].note).toBeUndefined();
  });
  it("takes the figure text as data: one with a quote, a semicolon or an id that is not digits is skipped and never reaches a question", async () => {
    const bad = ["closed:owner=1'", "closed;drop", "closed:owner=abc", "closed:stage=won", "forecast", "closed:owner=1' or (1=1"];
    const r = await go([month("good", "closed"), ...bad.map((f, i) => month(`bad${i}`, f))]);
    expect(r.items.map((i) => i.metric)).toEqual(["good"]);
    expect(r.picked.skipped.map((s) => s.metric).sort()).toEqual(bad.map((_, i) => `bad${i}`));
    expect(JSON.stringify(r.questions)).not.toMatch(/drop|owner=|abc|1' or|1=1/);
  });
  it("keeps the old settings as the fallback: the slugs in the Settings and the table Owners name the figure of a Metric that has none", async () => {
    const r = await go([month("closed-team"), month("pipe-team"), month("closed-ana"), month("other")], {
      settings: { closedMetric: "closed-team", pipelineMetric: "pipe-team" }, owners: [{ owner: "11", closed: "closed-ana" }],
    });
    expect(by(r)).toEqual({ "closed-team": 1150.25, "pipe-team": 900, "closed-ana": 150.25 });
    expect(r.picked.skipped.map((s) => s.metric)).toEqual(["other"]);
    await expect(go([month("a")], { settings: { closedMetric: "Not A Slug" } })).rejects.toThrow(/closedMetric/);
    // A figure the Feed names wins over the Settings.
    expect(by(await go([month("closed-team", "pipeline")], { settings: { closedMetric: "closed-team" } }))).toEqual({ "closed-team": 900 });
  });
  it("ends quietly when every period already has a value, and fails with the reason when nothing can be read", async () => {
    expect((await go([month("m", "closed", { filled: ["2026-09-01"] })])).sent).toEqual([]);
    await expect(go([month("m", "closed")], { answer: () => ({}) })).rejects.toThrow(/no deal/);
    // A figure that finds nothing is skipped by itself: the others still go.
    expect(by(await go([month("m", "closed:owner=99"), month("t", "closed")]))).toEqual({ t: 1150.25 });
  });
  it("files a true 0 for a period without a won deal when Zoho shows deals elsewhere, and a second run with nothing new ends green (#3575, #3576)", async () => {
    const none = (q: { key: string }) => (q.key === "open" ? OPEN : { data: [], info: { count: 0, more_records: false } });
    // The closed figure of an ended month has no won deal, but open deals are visible: the month's true 0 is filed, as is the one owner's with a deal.
    const first = await go([month("c", "closed"), month("ana", "closed:owner=11"), month("nobody", "closed:owner=99")], { answer: none });
    expect(by(first)).toEqual({ c: 0, ana: 0 });
    expect(first.picked.skipped).toEqual([]);
    // The skipped one says why, in plain words, and is not listed as filed.
    const text = String((await run(wf, "Figures", { Settings: one(SETTINGS), "Pick periods": await run(wf, "Pick periods", { Settings: one(SETTINGS), "What is filled": one({ year_start_month: 1, metrics: { items: [month("nobody", "closed:owner=99")], next: null } }), Owners: one({ owners: [] }) }, { at: TODAY }), Questions: [{ json: { key: "won|2026-09-01|2026-09-30", query: "q" } }, { json: { key: "open", query: "q" } }], "Read totals": [{ json: { data: [], info: { count: 0, more_records: false } } }, { json: OPEN }] }, { at: TODAY }).then((o) => o[0].json.none)));
    expect(text).toMatch(/^Skipped: nobody: Zoho CRM showed no deal of that owner in this run/);
    expect(text).not.toMatch(/Filed:/);
    // The second run: both Metrics already hold their value, so nothing is sent and nothing fails.
    const second = await go([month("c", "closed", { filled: ["2026-09-01"] }), month("ana", "closed:owner=11", { filled: ["2026-09-01"] })], { answer: none });
    expect(second.sent).toEqual([]);
  });
  it("says a refused Feed Key was refused, before anything is read from Zoho (#3574)", async () => {
    const nodes: Nodes = { Settings: one(SETTINGS), "What is filled": one({ error: { code: "unauthorized", message: "Send a valid Access Key." } }), Owners: one({ owners: [] }) };
    await expect(run(wf, "Pick periods", nodes, { at: TODAY })).rejects.toThrow(/Ziffr refused the key: Send a valid Access Key\. .*Check my setup/);
  });
  it("stops on a refused or oversized answer, and adds up one currency only when one is named", async () => {
    await expect(go([month("m", "pipeline")], { answer: () => ({ data: [], info: { more_records: true } }) })).rejects.toThrow(/more groups/);
    await expect(go([month("m", "pipeline")], { answer: () => ({ message: "no" }) })).rejects.toThrow(/did not answer/);
    const eur = (c: string) => () => ({ data: [zt("11", 7, { Currency: c })] });
    await expect(go([month("m", "closed")], { settings: { currency: "eur" }, answer: eur("USD") })).rejects.toThrow(/not in EUR \(USD\)/);
    await expect(go([month("m", "closed")], { settings: { currency: "eur" }, answer: eur("EUR") })).resolves.toBeTruthy();
    await expect(go([month("m", "closed")], { settings: { zohoApiDomain: "https://www.zohoapis.evil.example" } })).rejects.toThrow(/zohoApiDomain/);
  });
  it("has no commit or best case, and the Settings hold no Metric list", () => {
    expect(JSON.stringify(nodeOf(wf, "Settings"))).not.toMatch(/commit|bestCase|closingDays|lookback/);
  });
  it("pipeline-qtd asks for the open deals closing by the quarter's end", async () => {
    const r = await go([month("pipe", "pipeline"), month("pipe-qtd", "pipeline-qtd")], { answer: (q) => (q.key.startsWith("open|") ? { data: [zt("11", 7)] } : OPEN) });
    expect(r.questions.map((q) => q.key).sort()).toEqual(["open", "open|2026-09-30"]);
    expect(r.questions.find((q) => q.key === "open|2026-09-30")!.query).toContain("(Stage not in ('Closed Won', 'Closed Lost', 'Closed Lost to Competition')) and (Closing_Date between '1900-01-01' and '2026-09-30')");
    expect(by(r)["pipe-qtd"]).toBe(7);
  });
});

describe("CRM forecast templates: shape", () => {
  const logins = { hubspot: ["api.hubapi.com", "HubSpot App Token"], salesforce: ["acme.my.salesforce.com", "Salesforce account"], pipedrive: ["api.pipedrive.com", "Pipedrive API Token"], zoho: ["www.zohoapis.eu", "Zoho account"], attio: ["api.attio.com", "Attio API Key"] } as const;
  for (const crm of [...CRMS, "attio"] as const) {
    it(`${crm}: the Feed Key goes only to Ziffr, and the CRM login only to the CRM`, () => {
      const nodes: Nodes = { Settings: settings({ zohoApiDomain: "https://www.zohoapis.eu" }) };
      const requests = load(crm).nodes.filter((n) => n.type === "n8n-nodes-base.httpRequest") as (N8nNode & { credentials: Record<string, { name: string }> })[];
      const to = (n: N8nNode) => new URL(String(n.parameters.url).startsWith("=") ? worked(String(n.parameters.url).replaceAll("$json.key", "'key'"), nodes) : String(n.parameters.url));
      const [host, login] = logins[crm];
      expect(requests.filter((n) => TO_ZIFFR.includes(n.name)).map((n) => n.name).sort()).toEqual([...TO_ZIFFR].sort());
      for (const n of requests) {
        const ziffr = TO_ZIFFR.includes(n.name);
        // Attio's exchange rates come from a public service with no login at all: nothing of Ziffr's or the CRM's goes there.
        const rates = n.name === "Read rates";
        expect([to(n).protocol, to(n).host], n.name).toEqual(["https:", ziffr ? "z.example" : rates ? "api.frankfurter.dev" : host]);
        expect(Object.values(n.credentials ?? {}).map((c) => c.name), n.name).toEqual(ziffr ? ["Ziffr Feed Key"] : rates ? [] : [login]);
      }
    });
  }
  for (const crm of CRMS) {
    it.skipIf(crm === "zoho" || crm === "salesforce" || crm === "hubspot" || crm === "pipedrive")(`${crm}: runs weekly on Monday, and the table of salespeople is empty as shipped`, async () => {
      const wf = load(crm);
      const trigger = wf.nodes.find((n) => n.type === "n8n-nodes-base.scheduleTrigger")!;
      expect(trigger.parameters).toEqual({ rule: { interval: [{ field: "weeks", triggerAtDay: [1], triggerAtHour: 12 }] } });
      expect((await run(wf, "Owners", {}))[0].json).toEqual({ owners: [] });
    });
    it(`${crm}: the example line of the table works once its comment is taken away`, async () => {
      const wf = load(crm);
      const code = String(nodeOf(wf, "Owners").parameters.jsCode).replace("  // { owner", "  { owner");
      const owners = ((await (vm.runInNewContext(`(async function(){${code}})`) as () => Promise<Item[]>)())[0].json.owners) as Param[];
      expect(Object.keys(owners[0])).toEqual(crm === "pipedrive" || crm === "zoho" ? ["owner", "closed", "pipeline"] : ["owner", "closed", "pipeline", "commit", "bestCase"]);
    });
  }
});

describe("attio-forecast-feed.json: shape", () => {
  it("runs every day at 6, and the table of salespeople is empty as shipped", async () => {
    const wf = load("attio");
    const trigger = wf.nodes.find((n) => n.type === "n8n-nodes-base.scheduleTrigger")!;
    expect(trigger.parameters).toEqual({ rule: { interval: [{ triggerAtHour: 6 }] } });
    expect((await run(wf, "Owners", {}))[0].json).toEqual({ owners: [] });
  });
  it("reads the Feed's Metrics page by page; a wrong figure on a Feed Metric leaves only that Metric out, a wrong Metric of the Settings stops the run", async () => {
    const wf = load("attio");
    expect(nodeOf(wf, "What is filled").parameters.options).toBeDefined();
    const setO = { pipelineMetric: "REPLACE-WITH-X", closedWonMetric: "REPLACE-WITH-Y", commitAttribute: "commit_3", worstAttribute: "REPLACE-WITH-W" };
    const go = async (metrics: Param[], s: Param = setO, owners: Param[] = []) => (await run(wf, "Period", { Settings: attioSettings(s), "What is filled": attioOverview({ metrics }), Owners: one({ owners }) }, { at: MID_QUARTER }))[0].json as { feed: Param[]; feedSkipped: string[] };
    const q = { period: "quarter", current: "2026-10-01" };
    const ok = await go([{ slug: "pipe", ...q, figure: "pipeline" }, { slug: "pipe-a", ...q, figure: "pipeline:owner=A" }]);
    expect(ok.feed).toEqual([{ slug: "pipe", figure: "pipeline", owner: "" }, { slug: "pipe-a", figure: "pipeline", owner: "A" }]);
    const bad = await go([
      { slug: "month", period: "month", current: "2026-10-01", figure: "pipeline" }, { slug: "odd", ...q, figure: "Pipeline" }, { slug: "odd2", ...q, figure: "pipeline:owner=A;drop" },
      { slug: "odd3", ...q, figure: "pipeline:team=A" }, { slug: "wrong-day", period: "quarter", current: "2026-07-01", figure: "best" }, { slug: "need", ...q, figure: "worst" },
      { slug: "d1", ...q, figure: "commit" }, { slug: "d2", ...q, figure: "commit" }, { slug: "fine", ...q, figure: "closedWonDeals" },
    ]);
    expect(bad.feed).toEqual([{ slug: "fine", figure: "closedWonDeals", owner: "" }]);
    const why = bad.feedSkipped.join(" | ");
    for (const m of ["month", "odd", "odd2", "odd3", "wrong-day", "need", "d1", "d2"]) expect(why, m).toContain("The Metric " + m + " is left out");
    expect(why).toMatch(/worst needs Settings: worstAttribute/);
    // The Settings win: a Feed Metric for a figure they already fill is left out.
    expect((await go([{ slug: "other", ...q, figure: "pipeline" }], { pipelineMetric: "pipeline" })).feed).toEqual([]);
    // A Metric named in the Settings that does not fit still stops the run.
    await expect(go([{ slug: "pipeline", period: "month", current: "2026-10-01" }], { pipelineMetric: "pipeline" })).rejects.toThrow(/pipeline is not quarterly/);
  });
  it("the example line of the table works once its comment is taken away", async () => {
    const code = String(nodeOf(load("attio"), "Owners").parameters.jsCode).replace("  // { owner", "  { owner");
    const owners = ((await (vm.runInNewContext(`(async function(){${code}})`) as () => Promise<Item[]>)())[0].json.owners) as Param[];
    expect(Object.keys(owners[0])).toEqual(["owner", "closedWon", "closedLost", "pipeline", "commit", "worst", "best", "yearWon", "yearLost", "nextPipeline", "nextCommit", "nextWorst", "nextBest"]);
  });
});
