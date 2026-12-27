// The NetSuite finance template (docs/automations/netsuite-feed.json; GLOSSARY: Automation Template, Feed, Metric): its Code nodes
// are run as n8n runs them, against made-up SuiteQL answers. No n8n and no NetSuite account is used.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { repoFile } from "./test/repo-file";

type Param = Record<string, unknown>;
type N8nNode = { name: string; type: string; parameters: Param };
type Item = { json: Param };
type Nodes = Record<string, Item[]>;
type Q = { key: string; q: string; idle?: boolean };

const wf = JSON.parse(readFileSync(repoFile("docs/automations/netsuite-feed.json"), "utf8")) as { nodes: N8nNode[] };
const nodeOf = (name: string) => wf.nodes.find((n) => n.name === name)!;
const TODAY = "2026-10-05T12:00:00Z"; // September and the third quarter have ended
const SETTINGS = { ziffrUrl: "https://z.example", instanceUrl: "https://1234567-sb1.suitetalk.api.netsuite.com", clientId: "a".repeat(64), certificateId: "Cert_id-12345", oneWorld: "yes", accountingBook: "1", timeZone: "UTC" };
const FIGURES = ["revenue", "expenses", "sales-orders", "sales-orders-value", "receivables-open", "receivables-overdue", "payables-open", "cash-in-bank", "new-customers"];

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
const month = (slug: string, figure: string) => ({ slug, period: "month", current: "2026-10-01", filled: [], figure });
const answer = (line: Param) => ({ items: [line] });

const counted = (n: string) => ({ statusCode: 200, body: { items: [{ n }] } });
async function go(metrics: Param[], o: { settings?: Param; answer?: (q: Q) => Param; subsidiaries?: Param; lines?: Param; at?: string } = {}) {
  const nodes: Nodes = {
    "Count subsidiaries": [{ json: o.subsidiaries ?? counted("1") }],
    "Count line subsidiaries": [{ json: o.lines ?? counted("1") }],
    Settings: [{ json: { ...SETTINGS, ...o.settings } }],
    "What is filled": [{ json: { name: "Books", year_start_month: 1, metrics: { items: metrics, next: null } } }],
  };
  nodes["Pick periods"] = await run("Pick periods", nodes, o);
  nodes.Questions = await run("Questions", nodes, o);
  const questions = nodes.Questions.map((i) => i.json as unknown as Q);
  nodes["Read totals"] = questions.map((q) => ({ json: (o.answer ?? (() => answer({ n: "5", total: "1234.567", currencies: "1" })))(q) }));
  const figures = await run("Figures", nodes, o);
  const out = figures.length ? await run("Shape values", nodes, { ...o, input: figures }) : [];
  return {
    skipped: [...(nodes["Pick periods"][0].json.skipped as { why: string }[]), ...((figures[0]?.json.skipped ?? []) as { why: string }[])],
    questions,
    items: (out[0]?.json.items ?? []) as { metric: string; period: string; value: number }[],
  };
}

describe("netsuite-feed.json", () => {
  it("signs in and reads only at a suitetalk.api.netsuite.com address, without redirects, with no key in the file", async () => {
    for (const name of ["Get access token", "Read totals"]) {
      const n = nodeOf(name);
      expect(n.parameters).toMatchObject({ method: "POST", options: { redirect: { redirect: { followRedirects: false } } } });
      const code = String(n.parameters.url).slice(3, -2);
      const url = (instanceUrl: string) => String(vm.runInNewContext(code, { $: () => ({ first: () => ({ json: { instanceUrl } }) }) }));
      expect(url(" https://1234567.suitetalk.api.netsuite.com/ ")).toMatch(/^https:\/\/1234567\.suitetalk\.api\.netsuite\.com\/services\/rest\//);
      for (const bad of ["http://1.suitetalk.api.netsuite.com", "https://suitetalk.api.netsuite.com.evil.example", "https://1.suitetalk.api.netsuite.com.evil.example", "https://evil.example/.suitetalk.api.netsuite.com", "https://a@evil.example"]) expect(url(bad), bad).toBe("");
    }
    const claims = (await run("Sign-in claims", { Settings: [{ json: SETTINGS }] }))[0].json as { claims: Record<string, number | string>; tokenUrl: string };
    expect(claims.claims).toMatchObject({ iss: SETTINGS.clientId, scope: "rest_webservices", aud: `${SETTINGS.instanceUrl}/services/rest/auth/oauth2/v1/token` });
    expect(Number(claims.claims.exp) - Number(claims.claims.iat)).toBeLessThan(3600);
    await expect(run("Sign-in claims", { Settings: [{ json: { ...SETTINGS, instanceUrl: "https://evil.example" } }] })).rejects.toThrow(/instanceUrl/);
    expect(JSON.stringify(wf)).not.toContain("PRIVATE KEY");
  });
  it("asks NetSuite for a sum or a count only, for every figure, narrowed to a subsidiary", async () => {
    for (const name of FIGURES) {
      const r = await go([month("m", `${name}:subsidiary=7`)]);
      expect(r.items.map((i) => i.metric), name).toEqual(["m"]);
      for (const { q } of r.questions) {
        expect(q, name).toMatch(/^SELECT COUNT\(\*\) AS n(, NVL\(SUM\()?/);
        expect(q, name).toMatch(/subsidiary = 7/);
        expect(q, name).not.toMatch(/name|entityid|memo/i);
      }
    }
  });
  it("keeps the days of the period and the sign of the books", async () => {
    const [ask, seen] = (await go([month("r", "revenue")])).questions;
    expect(ask.q).toContain("SUM(NVL(tal.credit, 0) - NVL(tal.debit, 0))");
    expect(ask.q).toContain("t.trandate >= TO_DATE('2026-09-01', 'YYYY-MM-DD') AND t.trandate < TO_DATE('2026-10-01', 'YYYY-MM-DD')");
    expect(seen.q).not.toContain("TO_DATE");
    const [cash] = (await go([month("c", "cash-in-bank")])).questions;
    expect(cash.q).toContain("SUM(NVL(tal.debit, 0) - NVL(tal.credit, 0))");
    expect(cash.q).not.toContain("trandate >=");
    expect((await go([month("r", "revenue")])).items).toEqual([{ metric: "r", period: "2026-09-01", value: 1234.57 }]);
  });
  it("skips a figure text that could change a query, which never reaches a question", async () => {
    const bad = ["revenue:subsidiary=1 OR 1=1", "revenue:subsidiary=abc", "revenue'--", "revenue:book=2", "constructor"];
    const r = await go(bad.map((f, i) => month(`m${i}`, f)));
    expect(r.items).toEqual([]);
    expect(r.skipped.length).toBe(bad.length);
    expect(r.questions.map((q) => q.q).join()).not.toMatch(/OR 1=1|--|abc/);
    await expect(go([month("m", "revenue")], { settings: { accountingBook: "1 OR 1=1" } })).rejects.toThrow(/accountingBook/);
  });
  it("sends a 0 only when such records are seen at other times, and never a mix of currencies", async () => {
    const quiet = (seen: string) => ({ answer: (q: Q) => answer(q.q.includes("TO_DATE") ? { n: "0", total: "0", currencies: "0" } : { n: seen, total: "9", currencies: seen === "0" ? "0" : "1" }) });
    expect((await go([month("r", "revenue")], quiet("4"))).items[0].value).toBe(0);
    // Nothing to send and something to tell: the run fails with the report, so it shows in n8n.
    await expect(go([month("r", "revenue")], quiet("0"))).rejects.toThrow(/nothing is sent/);
    const mixed = await go([month("r", "revenue"), month("n", "new-customers")], { answer: () => answer({ n: "5", total: "10", currencies: "2" }) });
    expect(mixed.items.map((i) => i.metric)).toEqual(["n"]);
    expect(mixed.skipped[0].why).toMatch(/different currencies/);
  });
  it("refuses a sum when more than one currency was ever seen, though the period has one", async () => {
    const seenTwo = { answer: (q: Q) => answer(q.q.includes("TO_DATE") ? { n: "2", total: "10", currencies: "1" } : { n: "9", currencies: "2" }) };
    const r = await go([month("r", "revenue"), month("o", "sales-orders-value"), month("n", "new-customers")], seenTwo);
    expect(r.items.map((i) => i.metric)).toEqual(["n"]);
    expect(r.skipped.map((x) => x.why).join()).toMatch(/different currencies/);
    for (const figure of ["revenue", "receivables-open", "sales-orders-value"]) {
      const [, seen] = (await go([month("m", figure)])).questions;
      expect(seen.q, figure).toContain("COUNT(DISTINCT s.currency) AS currencies");
    }
    // A named subsidiary has one base currency.
    expect((await go([month("r", "revenue:subsidiary=7")], seenTwo)).items).toHaveLength(1);
    // No currencies in the answer is not taken for one currency.
    await expect(go([month("r", "revenue")], { answer: () => answer({ n: "5", total: "10" }) })).rejects.toThrow(/currencies/);
  });
  it("with oneWorld no, sends a sum only when NetSuite shows no second subsidiary", async () => {
    const send = async (o: { subsidiaries?: Param; lines?: Param }) => (await go([month("r", "revenue")], { settings: { oneWorld: "no" }, answer: () => answer({ n: "5", total: "10" }), ...o }).catch((e: Error) => e.message));
    const missing = (text: string) => ({ statusCode: 400, body: { "o:errorDetails": [{ detail: text }] } });
    for (const ok of [{}, { subsidiaries: missing("Record 'subsidiary' was not found."), lines: missing("Unknown identifier 'subsidiary'.") }, { lines: counted("0") }]) {
      expect(await send(ok)).toMatchObject({ items: [{ value: 10 }] });
    }
    for (const bad of [{ subsidiaries: counted("3") }, { lines: counted("2") }, { subsidiaries: missing("Record 'subsidiary' was not found."), lines: counted("2") }, { subsidiaries: { statusCode: 401, body: { detail: "subsidiary not found" } } }, { lines: { statusCode: 500, body: {} } }]) {
      expect(await send(bad), JSON.stringify(bad)).toMatch(/oneWorld/);
    }
    for (const name of ["Count subsidiaries", "Count line subsidiaries"]) expect(nodeOf(name).parameters).toMatchObject({ method: "POST", options: { redirect: { redirect: { followRedirects: false } }, response: { response: { neverError: true } } } });
  });
  it("leaves cancelled sales orders out, however NetSuite writes the status", async () => {
    for (const q of (await go([month("o", "sales-orders")])).questions) expect(q.q).toContain("t.status NOT IN ('C', 'SalesOrd:C')");
  });
  it("fails, and sends nothing, when an answer is not a count", async () => {
    await expect(go([month("r", "revenue")], { answer: () => ({ error: "no" }) })).rejects.toThrow(/did not answer/);
  });
});
