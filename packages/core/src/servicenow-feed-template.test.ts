// The ServiceNow service desk template (docs/automations/servicenow-feed.json; GLOSSARY: Automation Template, Feed, Metric): its
// Code nodes are run as n8n runs them, against made-up Aggregate API answers. No n8n and no ServiceNow instance is used.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { repoFile } from "./test/repo-file";

type Param = Record<string, unknown>;
type N8nNode = { name: string; type: string; parameters: Param };
type Item = { json: Param };
type Nodes = Record<string, Item[]>;
type Q = { key: string; path: string; idle?: boolean };

const wf = JSON.parse(readFileSync(repoFile("docs/automations/servicenow-feed.json"), "utf8")) as { nodes: N8nNode[] };
const nodeOf = (name: string) => wf.nodes.find((n) => n.name === name)!;
const GROUP = "0123456789abcdef0123456789abcdef";
const TODAY = "2026-10-05T12:00:00Z"; // Monday: September and the third quarter have ended

async function run(name: string, nodes: Nodes, o: { input?: Item[]; at?: string } = {}): Promise<Item[]> {
  const now = Date.parse(o.at ?? TODAY);
  class Clock extends Date {
    constructor(...a: unknown[]) { if (a.length) super(...(a as [number])); else super(now); }
    static now() { return now; }
  }
  const input = o.input ?? [{ json: {} }];
  const sandbox = { $: (n: string) => ({ first: () => nodes[n][0], all: () => nodes[n] }), $input: { first: () => input[0], all: () => input }, $execution: { id: "42" }, Date: Clock, Intl, console };
  return (vm.runInNewContext(`(async function(){${nodeOf(name).parameters.jsCode}})`, sandbox) as () => Promise<Item[]>)();
}
const month = (slug: string, figure: string, extra: Param = {}) => ({ slug, period: "month", current: "2026-10-01", filled: [], figure, ...extra });
/** ServiceNow answers numbers as text. */
const stats = (count: number, avg?: string) => ({ result: { stats: { count: String(count), ...(avg === undefined ? {} : { avg: { calendar_stc: avg } }) } } });

/** The control questions as a ServiceNow that applies every condition answers them: nothing from before 1971, and no made-up SLA target. */
const early = (q: Q, op: "<" | ">=") => new RegExp(`${op}javascript:gs\\.dateGenerate\\('(1970-12-31|1971-01-01)'`).test(decoded(q));
const nothing = (q: Q) => early(q, "<") || decoded(q).includes("ziffr_no_such_target");
const working = (rest: (q: Q) => Param) => (q: Q) => (nothing(q) ? stats(0) : early(q, ">=") ? stats(9) : rest(q));

async function go(metrics: Param[], o: { timeZone?: string; at?: string; answer?: (q: Q) => Param } = {}) {
  const nodes: Nodes = {
    Settings: [{ json: { ziffrUrl: "https://z.example", instanceUrl: "https://acme.service-now.com", timeZone: o.timeZone ?? "UTC" } }],
    "What is filled": [{ json: { name: "Desk", year_start_month: 1, metrics: { items: metrics, next: null } } }],
  };
  nodes["Pick periods"] = await run("Pick periods", nodes, o);
  nodes.Questions = await run("Questions", nodes, o);
  const questions = nodes.Questions.map((i) => i.json as unknown as Q);
  nodes["Read totals"] = questions.map((q) => ({ json: (o.answer ?? working(() => stats(5, "5400")))(q) }));
  const figures = await run("Figures", nodes, o);
  const out = figures.length ? await run("Shape values", nodes, { ...o, input: figures }) : [];
  return {
    picked: nodes["Pick periods"][0].json as { skipped: { metric: string; why: string }[] },
    questions,
    items: (out[0]?.json.items ?? []) as { metric: string; period: string; value: number }[],
  };
}
const decoded = (q: Q) => decodeURIComponent(q.path);

describe("servicenow-feed.json", () => {
  it("only reads, with GET, and only from a service-now.com address", () => {
    const n = nodeOf("Read totals");
    expect(n.parameters).toMatchObject({ method: "GET", genericAuthType: "oAuth2Api" });
    const code = /\{\{([\s\S]*?)\}\}(?=\/api)/.exec(String(n.parameters.url))![1];
    const host = (instanceUrl: string) => String(vm.runInNewContext(code, { $: () => ({ first: () => ({ json: { instanceUrl } }) }) }));
    expect(host(" https://acme.service-now.com/ ")).toBe("https://acme.service-now.com");
    for (const bad of ["http://acme.service-now.com", "https://service-now.com.evil.example", "https://acme.service-now.com.evil.example", "https://evil.example/.service-now.com", "https://a@evil.example"]) expect(host(bad), bad).toBe("");
  });
  it("asks for counts of the ended period's days, written in GMT from the time zone of the Settings", async () => {
    const r = await go([month("o", "incidents-opened"), month("h", "incidents-open-high")], { timeZone: "Europe/Berlin" });
    const all = r.questions.map(decoded);
    expect(all.every((p) => p.includes("sysparm_count=true"))).toBe(true);
    expect(all).toContain("incident?sysparm_count=true&sysparm_query=opened_at>=javascript:gs.dateGenerate('2026-08-31','22:00:00')^opened_at<javascript:gs.dateGenerate('2026-09-30','22:00:00')");
    expect(all).toContain("incident?sysparm_count=true&sysparm_query=active=true^resolved_atISEMPTY^priorityIN1,2");
    // The autumn change of the clocks falls inside October: its two ends have different offsets.
    const october = await go([month("o", "incidents-opened", { current: "2026-11-01" })], { timeZone: "Europe/Berlin", at: "2026-11-05T12:00:00Z" });
    expect(decoded(october.questions[0])).toContain("'2026-09-30','22:00:00')^opened_at<javascript:gs.dateGenerate('2026-10-31','23:00:00')");
  });
  it("has a question for every figure, on the right table, and narrows each to an assignment group", async () => {
    const figures: Record<string, [string, string]> = {
      "incidents-opened": ["incident", "assignment_group"], "incidents-resolved": ["incident", "assignment_group"], "incidents-open": ["incident", "assignment_group"],
      "incidents-open-high": ["incident", "assignment_group"], "resolve-hours": ["incident", "assignment_group"], "sla-met": ["task_sla", "task.assignment_group"],
      "sla-breached": ["task_sla", "task.assignment_group"], "requests-opened": ["sc_req_item", "assignment_group"], "requests-closed": ["sc_req_item", "assignment_group"],
      "changes-closed": ["change_request", "assignment_group"],
    };
    for (const [name, [table, field]] of Object.entries(figures)) {
      const r = await go([month("m", `${name}:group=${GROUP}`)]);
      expect(r.items.map((i) => i.metric), name).toEqual(["m"]);
      for (const p of r.questions.map(decoded)) {
        if (p.includes("ziffr_no_such_target")) expect(name).toMatch(/^sla-/);
        expect(p.startsWith(`${table}?`), name).toBe(true);
        expect(p, name).toContain(`${field}=${GROUP}`);
      }
    }
    const sla = (await go([month("m", "sla-breached")])).questions.map(decoded)[0];
    expect(sla).toContain("task.sys_class_name=incident^sla.target=resolution^stage=completed^has_breached=true^end_time>=");
  });
  it("skips a figure text that could change a query, which never reaches a question", async () => {
    const bad = [`incidents-opened:group=${GROUP}^ORactive=true`, "incidents-opened:group=abc", "incidents-opened^x", "incidents-opened:table=sys_user", "constructor"];
    const r = await go([month("good", "incidents-opened"), ...bad.map((f, i) => month(`bad${i}`, f))]);
    expect(r.items.map((i) => i.metric)).toEqual(["good"]);
    expect(r.picked.skipped.map((s) => s.metric).sort()).toEqual(bad.map((_, i) => `bad${i}`));
    expect(r.questions.map(decoded).join()).not.toMatch(/ORactive|sys_user|abc/);
  });
  it("sends hours from ServiceNow's average, a true 0 only when such records are seen at other times, and nothing otherwise", async () => {
    const r = await go([month("hours", "resolve-hours")]);
    expect(r.items).toEqual([{ metric: "hours", period: "2026-09-01", value: 1.5 }]);
    expect(decoded(r.questions[0])).toContain("sysparm_avg_fields=calendar_stc");
    const dated = (q: Q) => decoded(q).includes("dateGenerate");
    const zero = await go([month("z", "incidents-opened"), month("hours", "resolve-hours")], { answer: working((q) => stats(dated(q) ? 0 : 3)) });
    expect(zero.items.map((i) => [i.metric, i.value])).toEqual([["z", 0]]);
    await expect(go([month("z", "incidents-opened")], { answer: () => stats(0) })).rejects.toThrow(/no such record/);
  });
  it("sends nothing for a figure when ServiceNow does not apply a condition, and says which", async () => {
    // ServiceNow drops a condition it does not know: the question then matches everything, also "before 1971".
    const dropped = (field: string) => (q: Q) => (early(q, "<") && decoded(q).includes(`${field}<`) ? stats(7) : working(() => stats(5, "5400"))(q));
    for (const [figure, field] of [["incidents-opened", "opened_at"], ["incidents-resolved", "resolved_at"], ["resolve-hours", "resolved_at"], ["sla-met", "end_time"], ["requests-closed", "closed_at"]]) {
      await expect(go([month("m", figure)], { answer: dropped(field) }), figure).rejects.toThrow(`did not apply the condition on "${field}"`);
    }
    // A field nobody fills, or a date form that matches nothing: no 0 is filed.
    const unmatched = (q: Q) => (early(q, ">=") ? stats(0) : working(() => stats(0))(q));
    await expect(go([month("m", "incidents-resolved")], { answer: (q) => (decoded(q).includes("dateGenerate") ? unmatched(q) : stats(3)) })).rejects.toThrow(/matched no record with a "resolved_at"/);
    const target = (q: Q) => (decoded(q).includes("ziffr_no_such_target") ? stats(4) : working(() => stats(5))(q));
    await expect(go([month("m", "sla-breached")], { answer: target })).rejects.toThrow(/sla\.target/);
    const other = await go([month("m", "sla-met"), month("o", "incidents-open")], { answer: target });
    expect(other.items.map((i) => i.metric)).toEqual(["o"]);
    // The controls are asked in the same scope as the figure.
    for (const p of (await go([month("m", `sla-met:group=${GROUP}`)])).questions.map(decoded)) expect(p).toContain(`task.assignment_group=${GROUP}`);
  });
  it("stops when ServiceNow does not answer with a count, and asks nothing that counts when every period is filled", async () => {
    await expect(go([month("m", "incidents-opened")], { answer: () => ({ error: { message: "User Not Authenticated" } }) })).rejects.toThrow(/did not answer with a count/);
    const done = await go([month("m", "incidents-opened", { filled: ["2026-09-01"] })]);
    expect(done.items).toEqual([]);
    expect(done.questions).toHaveLength(1);
    expect(done.questions[0].idle).toBe(true);
    expect(decoded(done.questions[0])).toContain("sys_idISEMPTY");
  });
});
