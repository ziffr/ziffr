/** The Zuora Automation Template (Connector for a Feed): what it asks Zuora Data Query, what it refuses, and the rows it makes, run against made-up answers. */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { repoFile } from "./test/repo-file";

type Item = { json: Record<string, unknown> };
const wf = JSON.parse(readFileSync(repoFile("docs/automations/zuora-feed.json"), "utf8")) as { nodes: { name: string; type: string; parameters: Record<string, unknown> }[]; connections: Record<string, { main: { node: string }[][] }> };
const node = (name: string) => wf.nodes.find((n) => n.name === name)!;

class Clock extends Date {
  constructor(...a: unknown[]) { super(...((a.length ? a : ["2026-10-05T12:00:00Z"]) as [string])); }
  static override now() { return Date.parse("2026-10-05T12:00:00Z"); }
}
function run(name: string, nodes: Record<string, Item[]>, input: Item[] = [], runIndex = 0): Promise<Item[]> {
  const $ = (n: string) => ({ first: () => nodes[n][0], all: () => nodes[n] });
  return vm.runInNewContext(`(async function(){${node(name).parameters.jsCode as string}})()`, { $, $input: { first: () => input[0], all: () => input }, $runIndex: runIndex, $execution: { id: "42" }, Date: Clock, Intl, console: { log: () => {} } });
}
const settings = { ziffrUrl: "https://ziffr.example", baseUrl: "https://rest.eu.zuora.com", currencyFrom: "account", timeZone: "Europe/Berlin", closingDays: "2", lookback: "1" };
const month = (slug: string, figure: string) => ({ slug, period: "month", current: "2026-10-01", filled: [], figure });

/** One run up to the rows: the fake answers every question of "Questions" with what `answer` says for its SQL. */
async function go(metrics: object[], answer: (sql: string) => object = () => ({ n: 4, total: 10.005, currencies: 1 }), extra: Partial<typeof settings> = {}) {
  const nodes: Record<string, Item[]> = { Settings: [{ json: { ...settings, ...extra } }], "What is filled": [{ json: { name: "f", year_start_month: 1, metrics: { items: metrics, next: null } } }] };
  nodes["Pick periods"] = await run("Pick periods", nodes);
  nodes.Questions = await run("Questions", nodes);
  const sql = nodes.Questions.map((i) => i.json.q as string).join(" UNION ALL ");
  nodes["Read totals"] = [{ json: { data: sql.split(" UNION ALL ").map((part) => JSON.stringify({ k: /^SELECT '(\w+)'/.exec(part)![1], ...answer(part) })).join("\n") } }];
  const figures = await run("Figures", nodes);
  return { sql, figures: figures[0]?.json as { rows: Record<string, unknown>[]; skipped: { metric: string; why: string }[] } | undefined, nodes };
}
const FIGURES = ["mrr", "active-subscriptions", "new-subscriptions", "cancelled-subscriptions", "amount-invoiced", "payments-collected", "receivables-overdue"];

describe("zuora-feed", () => {
  it("sends the login only to Zuora's REST hosts, follows no redirect and holds no secret", () => {
    for (const name of ["Submit query", "Check jobs"]) {
      const url = String(node(name).parameters.url);
      const at = (baseUrl: string) => vm.runInNewContext(url.slice(3, -2), { $: () => ({ first: () => ({ json: { baseUrl } }) }), $json: { data: { id: "abc" } }, encodeURIComponent });
      for (const host of ["rest.zuora.com", "rest.na.zuora.com", "rest.eu.zuora.com", "rest.ap.zuora.com", "rest.apisandbox.zuora.com", "rest.sandbox.na.zuora.com", "rest.sandbox.eu.zuora.com", "rest.test.zuora.com", "rest.test.eu.zuora.com", "rest.test.ap.zuora.com"]) expect(at(`https://${host}/`)).toContain(`https://${host}/query/jobs`);
      for (const bad of ["http://rest.zuora.com", "https://rest.zuora.com.evil.example", "https://evil.example/rest.zuora.com", "https://rest.evil.zuora.com", "https://rest.zuora.com@evil.example", "https://zuora.com"]) expect(at(bad)).toBe("");
      expect(node(name).parameters.options).toMatchObject({ redirect: { redirect: { followRedirects: false } } });
    }
    expect(node("Read totals").parameters.authentication).toBe("none");
    expect(JSON.stringify(wf)).not.toMatch(/client_secret|clientSecret|Bearer [A-Za-z0-9]/);
  });

  it("waits and looks again until the jobs are done", () => {
    expect(wf.connections["All jobs done?"].main[0][0].node).toBe("Read totals");
    expect(wf.connections["All jobs done?"].main[1][0].node).toBe("Wait for Zuora");
  });

  it("goes on only when every job is done, gives up after 60 looks and reads answers only from Amazon S3", async () => {
    const job = (queryStatus: string, dataFile = "https://b.s3.us-west-2.amazonaws.com/f.json?X-Amz-Signature=1") => ({ json: { data: { id: "0123456789abcdef", queryStatus, dataFile } } });
    expect((await run("Job status", {}, [job("completed"), job("in_progress")]))[0].json.done).toBe(false);
    expect((await run("Job status", {}, [job("completed")]))[0].json.done).toBe(true);
    await expect(run("Job status", {}, [job("in_progress")], 59)).rejects.toThrow("15 minutes");
    await expect(run("Job status", {}, [job("failed")])).rejects.toThrow("failed");
    await expect(run("Job status", {}, [job("completed", "https://evil.example/f.json")])).rejects.toThrow("Amazon S3");
    await expect(run("Job status", {}, [{ json: { success: false } }])).rejects.toThrow("query job");
  });

  it("asks a count or a sum for every figure, with the period's days, and no names or rows", async () => {
    const { sql, figures } = await go(FIGURES.map((f) => month(f, f)));
    expect(figures!.rows.map((r) => r.metric)).toEqual(FIGURES);
    expect(figures!.rows.find((r) => r.metric === "amount-invoiced")).toMatchObject({ period: "2026-09-01", value: 10.01 });
    expect(figures!.rows.find((r) => r.metric === "active-subscriptions")).toMatchObject({ value: 4 });
    expect(figures!.rows.find((r) => r.metric === "mrr")).toMatchObject({ note: expect.stringContaining("Approximate") });
    expect(sql).toContain("i.status = 'Posted' AND i.invoicedate >= DATE '2026-09-01' AND i.invoicedate <= DATE '2026-09-30'");
    expect(sql).toContain("y.status = 'Processed'");
    expect(sql).toContain("s.islatestversion = TRUE");
    for (const part of sql.split(" UNION ALL ")) expect(part).toMatch(/^SELECT 'q\d+' AS k, COUNT\(\*\) AS n, /);
    expect(sql).not.toMatch(/\bname\b|\*(?!\))/);
  });

  it("restricts to one currency, taken from the account or the subscription", async () => {
    const own = await go([month("a", "mrr:currency=eur"), month("b", "payments-collected:currency=usd")], () => ({ n: 1, total: 5, currencies: 1 }));
    expect(own.sql).toContain("a.currency = 'EUR'");
    expect(own.sql).toContain("y.currency = 'USD'");
    expect((await go([month("a", "mrr:currency=eur")], undefined, { currencyFrom: "subscription" })).sql).toContain("s.currency = 'EUR'");
    await expect(go([month("a", "mrr")], undefined, { currencyFrom: "account' OR 1=1" })).rejects.toThrow("currencyFrom");
  });

  it("never lets a figure text into a query", async () => {
    const { sql, figures, nodes } = await go([month("a", "mrr:currency=e'r"), month("b", "mrr'; DROP TABLE x"), month("c", "mrr:subsidiary=1"), month("d", "invoice")]);
    expect(sql).not.toMatch(/DROP|subsidiary|e'r/);
    expect(figures).toBeUndefined(); // no row, and nothing was asked about these Metrics
    const picked = nodes["Pick periods"][0].json.skipped as { metric: string }[];
    expect(picked.map((s) => s.metric)).toEqual(["a", "b", "c", "d"]);
  });

  it("sends 0 only when such records exist at other times, and never mixes currencies", async () => {
    const quiet = await go([month("a", "amount-invoiced")], (part) => (part.includes("invoicedate >=") ? { n: 0, total: 0, currencies: 0 } : { n: 3, total: 9, currencies: 1 }));
    expect(quiet.figures!.rows).toMatchObject([{ value: 0 }]);
    const none = await go([month("a", "amount-invoiced")], () => ({ n: 0, total: 0, currencies: 0 }));
    expect(none.figures!.rows).toEqual([]);
    expect(none.figures!.skipped[0].why).toContain("not 0");
    const mixed = await go([month("a", "amount-invoiced")], () => ({ n: 2, total: 9, currencies: 2 }));
    expect(mixed.figures!.rows).toEqual([]);
    expect(mixed.figures!.skipped[0].why).toContain("currencies");
  });

  it("fails on an answer that is not a count", async () => {
    await expect(go([month("a", "new-subscriptions")], () => ({ n: "x" }))).rejects.toThrow("count");
  });

  it("puts many questions into at most five query jobs", async () => {
    const many = Array.from({ length: 80 }, (_, i) => month(`m${i}`, `amount-invoiced:currency=a${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`));
    const { nodes } = await go(many);
    expect(nodes.Questions.length).toBeLessThanOrEqual(5);
  });
});
