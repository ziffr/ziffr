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
const settings = { ziffrUrl: "https://ziffr.example", baseUrl: "https://rest.eu.zuora.com", currencyFrom: "account", creditMemos: "yes", timeZone: "Europe/Berlin", closingDays: "2", lookback: "1" };
const month = (slug: string, figure: string) => ({ slug, period: "month", current: "2026-10-01", filled: [], figure });

/** The questions of a query: a question may hold a UNION ALL of its own. */
const parts = (sql: string) => sql.split(/ UNION ALL (?=SELECT '(?:q\d+|idle)')/);
const fine = { n: 4, total: 9, currencies: 1, blank: 0, unmatched: 0 };

/** One run up to the rows: the fake answers every question of "Questions" with what `answer` says for its SQL. */
async function go(metrics: object[], answer: (sql: string) => object = () => ({ n: 4, total: 10.005, currencies: 1, blank: 0, unmatched: 0 }), extra: Partial<typeof settings> = {}) {
  const nodes: Record<string, Item[]> = { Settings: [{ json: { ...settings, ...extra } }], "What is filled": [{ json: { name: "f", year_start_month: 1, metrics: { items: metrics, next: null } } }] };
  nodes["Pick periods"] = await run("Pick periods", nodes);
  nodes.Questions = await run("Questions", nodes);
  const sql = nodes.Questions.map((i) => i.json.q as string).join(" UNION ALL ");
  nodes["Read totals"] = [{ json: { data: parts(sql).map((part) => JSON.stringify({ k: /^SELECT '(\w+)'/.exec(part)![1], ...answer(part) })).join("\n") } }];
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
    expect(sql).toContain("x.day >= DATE '2026-09-01' AND x.day <= DATE '2026-09-30'");
    expect(sql).toContain("y.status = 'Processed'");
    expect(sql).toContain("s.islatestversion = TRUE");
    for (const part of parts(sql)) expect(part).toMatch(/^SELECT 'q\d+' AS k, COUNT\(\*\) AS n, /);
    // The subscription's name only joins Charge Metrics to its charge.
    expect(sql.replaceAll("m.subscriptionname = s.name", "")).not.toMatch(/\bname\b|\*(?!\))/);
  });

  it("restricts to one currency, taken from the account or the subscription", async () => {
    const own = await go([month("a", "mrr:currency=eur"), month("b", "payments-collected:currency=usd")], () => ({ ...fine, n: 1, total: 5 }));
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
    const quiet = await go([month("a", "amount-invoiced")], (part) => (part.includes("x.day >=") ? { ...fine, n: 0, total: 0, currencies: 0 } : { ...fine, n: 3 }));
    expect(quiet.figures!.rows).toMatchObject([{ value: 0 }]);
    const none = await go([month("a", "amount-invoiced")], () => ({ ...fine, n: 0, total: 0, currencies: 0 }));
    expect(none.figures!.rows).toEqual([]);
    expect(none.figures!.skipped[0].why).toContain("not 0");
    const mixed = await go([month("a", "amount-invoiced")], () => ({ ...fine, n: 2, currencies: 2 }));
    expect(mixed.figures!.rows).toEqual([]);
    expect(mixed.figures!.skipped[0].why).toContain("currencies");
  });

  it("refuses a sum when more than one currency was ever seen, though the period has one", async () => {
    const seenTwo = (part: string) => (/ (x\.day|c\.effectivestartdate|y\.effectivedate|i\.duedate) /.test(part) ? fine : { ...fine, currencies: 2 });
    for (const figure of ["mrr", "amount-invoiced", "payments-collected", "receivables-overdue"]) {
      const r = await go([month("a", figure)], seenTwo);
      expect(r.figures!.rows, figure).toEqual([]);
      expect(r.figures!.skipped[0].why).toContain("currencies");
      // A named currency needs no other look.
      expect((await go([month("a", `${figure}:currency=eur`)], seenTwo)).figures!.rows, figure).toHaveLength(1);
    }
    // No currency at all on records that are there is not taken for one currency.
    expect((await go([month("a", "amount-invoiced")], () => ({ ...fine, currencies: 0 }))).figures!.rows).toEqual([]);
  });

  it("refuses a sum with a record that has no currency, also when a currency is named", async () => {
    const r = await go([month("a", "amount-invoiced"), month("b", "payments-collected:currency=eur"), month("n", "new-subscriptions")], () => ({ ...fine, blank: 1 }));
    expect(r.figures!.rows.map((x) => x.metric)).toEqual(["n"]);
    expect(r.figures!.skipped[0].why).toContain("no currency");
    expect(r.sql).toContain("(y.currency = 'EUR' OR y.currency IS NULL)");
    expect(r.sql).toContain("SUM(CASE WHEN y.currency IS NULL THEN 1 ELSE 0 END)");
  });

  it("takes MRR after discounts from Charge Metrics and sends none when they do not match the charges", async () => {
    const { sql } = await go([month("a", "mrr")]);
    expect(sql).toContain("SUM(mrrnetamount) AS net FROM chargemetrics");
    expect(sql).toContain("COALESCE(SUM(m.net), 0) AS total");
    expect(sql).toContain("c.chargemodel NOT LIKE 'Discount%'");
    const off = await go([month("a", "mrr"), month("p", "payments-collected")], () => ({ ...fine, unmatched: 1 }));
    expect(off.figures!.rows.map((x) => x.metric)).toEqual(["p"]);
    expect(off.figures!.skipped[0].why).toContain("Charge Metrics");
  });

  it("takes posted credit memos off the amount invoiced, or leaves them out where the Settings say there are none", async () => {
    const memos = "SELECT -cm.totalamount AS amount, cm.currency AS cur, cm.memodate AS day FROM creditmemo cm WHERE cm.status = 'Posted'";
    const invoiced = [month("a", "amount-invoiced"), month("p", "payments-collected")];
    const { sql } = await go(invoiced);
    expect(sql).toContain(memos);
    expect(sql).not.toContain("refund");
    expect((await go(invoiced, undefined, { creditMemos: "no" })).sql).not.toContain("creditmemo");
    await expect(go(invoiced, undefined, { creditMemos: "maybe" })).rejects.toThrow("creditMemos");
    expect(JSON.stringify(wf.nodes.find((n) => n.name === "Settings"))).toContain("creditMemos");
  });

  it("says on a yellow note what the money figures mean", () => {
    const note = wf.nodes.find((n) => n.type === "n8n-nodes-base.stickyNote" && String(n.parameters.content).includes("after discounts"))!;
    expect(note.parameters).not.toHaveProperty("color"); // n8n's default is yellow
    for (const words of ["credit memos", "Tax is included", "Refunds are not", "description"]) expect(note.parameters.content).toContain(words);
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
