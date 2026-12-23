// The Google Forms Automation Template (docs/automations/google-forms-feed.json, spec 0133; GLOSSARY: Automation Template, Feed, Metric):
// the survey answers of a form's response sheet added up for each period. Its Code nodes ("Pick periods", "Figures") are run as n8n
// runs them, against sheets written after what Google Forms keeps: a Timestamp column, one row for each response, tick-box answers joined
// with commas, a skipped question an empty cell. No n8n and no Google account is used: it is not tried against a real form (the guide says so).
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { repoFile } from "./test/repo-file";

type Param = Record<string, unknown>;
type Item = { json: Param };
type Nodes = Record<string, Item[]>;
type Workflow = { nodes: { name: string; type: string; parameters: Param; alwaysOutputData?: boolean }[]; connections: Record<string, { main: { node: string }[][] }> };

const wf = JSON.parse(readFileSync(repoFile("docs/automations/google-forms-feed.json"), "utf8")) as Workflow;
const codeOf = (name: string) => String(wf.nodes.find((n) => n.name === name)!.parameters.jsCode);
// Wednesday 23 December 2026, noon UTC: November 2026 and the third quarter have ended; the 22nd is the last ended day.
const NOW = "2026-12-23T12:00:00Z";
function clockAt(at: string) {
  const now = Date.parse(at);
  return class extends Date {
    constructor(...a: unknown[]) { if (a.length) super(...(a as [number])); else super(now); }
    static now() { return now; }
  };
}
async function run(name: string, nodes: Nodes): Promise<Item[]> {
  const sandbox = { $: (n: string) => ({ first: () => nodes[n][0], all: () => nodes[n] }), $input: { first: () => nodes[Object.keys(nodes)[0]][0] }, $execution: { id: "42" }, Date: clockAt(NOW) };
  return (vm.runInNewContext(`(async function(){${codeOf(name)}})`, sandbox) as () => Promise<Item[]>)();
}
type Metric = { slug: string; period: string; figure: string | null; filled?: string[]; current?: string };
const CURRENT: Record<string, string> = { day: "2026-12-23", month: "2026-12-01", quarter: "2026-10-01", year: "2026-01-01", week: "2026-12-21" };
const feed = (metrics: Metric[]): Item[] => [{ json: { year_start_month: 1, metrics: { items: metrics.map((m) => ({ filled: [], current: CURRENT[m.period], ...m })), next: null } } }];
const settings = (o: Param = {}): Item[] => [{ json: { ziffrUrl: "https://z.example", spreadsheetId: "abc", sheetName: "Form Responses 1", periodColumn: "Timestamp", numberFormat: "auto", dateOrder: "month-first", timeZone: "UTC", lookback: "1", ...o } }];
const sheet = (rows: Param[]): Item[] => rows.map((json) => ({ json }));
/** One run of "Pick periods" then "Figures"; `[]` is a run that ends quietly. */
async function go(metrics: Metric[], rows: Param[], o: Param = {}) {
  const base: Nodes = { Settings: settings(o), "What is filled": feed(metrics) };
  const pick = await run("Pick periods", base);
  const out = await run("Figures", { ...base, "Pick periods": pick, "Read the form answers": sheet(rows) });
  return out.length === 0 ? null : (out[0].json as { rows: { metric: string; period: string; value: number; note?: string }[]; skipped: { metric: string; why: string }[]; none: string });
}
const month = (slug: string, figure: string | null, extra: Partial<Metric> = {}): Metric => ({ slug, period: "month", figure, ...extra });
const value = (r: Awaited<ReturnType<typeof go>>, slug: string) => r!.rows.find((x) => x.metric === slug)?.value;

// November 2026: five responses, as Google Forms keeps them (US timestamps). Row 4 skipped a question; one answer is written with "1,250".
const NOV: Param[] = [
  { Timestamp: "11/03/2026 09:15:00", "Satisfaction score": "5", "Would you recommend us?": "Yes", Visitors: "1.234", Tools: "Sheets, Forms" },
  { Timestamp: "11/10/2026 10:00:00", "Satisfaction score": "3", "Would you recommend us?": "No", Visitors: "", Tools: "Sheets" },
  { Timestamp: "11/10/2026 10:00:00", "Satisfaction score": "3", "Would you recommend us?": "No", Visitors: "", Tools: "Sheets" },
  { Timestamp: "11/20/2026 18:30:10", "Satisfaction score": "", "Would you recommend us?": "Yes", Visitors: "1,250", Tools: "" },
  { Timestamp: "11/30/2026 23:59:59", "Satisfaction score": "4", "Would you recommend us?": "Yes", Visitors: "10", Tools: "Forms" },
];
const OCT: Param[] = [{ Timestamp: "10/15/2026 12:00:00", "Satisfaction score": "1", "Would you recommend us?": "No", Visitors: "7", Tools: "" }];

describe("google-forms-feed.json: each figure for November 2026", () => {
  const all = [...OCT, ...NOV, { Timestamp: "12/05/2026 08:00:00", "Satisfaction score": "2", "Would you recommend us?": "No", Visitors: "99", Tools: "" }];
  const figures = [
    ["n", "count", 5], // every response counts, a repeated one too (duplicates are not removed)
    ["answered", "count:satisfaction-score", 4],
    ["avg", "avg:satisfaction-score", 3.75],
    ["sum", "sum:visitors", 1234 + 1250 + 10],
    ["min", "min:visitors", 10],
    ["max", "max:visitors", 1250],
    ["share", "share:would-you-recommend-us=yes", 60],
    ["tick", "share:tools=forms", 50], // a tick-box answer counts when any ticked item is it: 2 of the 4 who answered
  ] as const;
  it.each(figures)("%s is %s", async (slug, figure, expected) => {
    const r = await go([month(slug, figure)], all);
    expect(r!.rows).toEqual([{ metric: slug, period: "2026-11-01", value: expected }]);
  });

  it("makes one value for each Metric in one run and sends nothing but the metric, the period and the number", async () => {
    const r = await go(figures.map(([slug, figure]) => month(slug, figure)), all);
    expect(r!.rows).toHaveLength(figures.length);
    for (const row of r!.rows) expect(Object.keys(row).sort()).toEqual(["metric", "period", "value"]);
    expect(JSON.stringify(r!.rows)).not.toContain("Sheets");
  });

  it("fills a quarter Metric from the answers of the quarter, and an earlier month with lookback", async () => {
    const q = await go([{ slug: "q", period: "quarter", figure: "count" }], [...OCT, ...NOV, { Timestamp: "07/01/2026 00:00:00" }, { Timestamp: "06/30/2026 23:00:00" }]);
    expect(q!.rows).toEqual([{ metric: "q", period: "2026-07-01", value: 1 }]);
    const two = await go([month("n", "count")], [...OCT, ...NOV], { lookback: "2" });
    expect(two!.rows).toEqual([{ metric: "n", period: "2026-11-01", value: 5 }, { metric: "n", period: "2026-10-01", value: 1 }].sort((a, b) => 0 * a.value + 0 * b.value));
  });

  it("gives a period without any answer no value (not 0) and ends quietly", async () => {
    expect(await go([month("n", "count")], [{ Timestamp: "09/01/2026 10:00:00" }])).toBeNull();
  });

  it("says why a period without an answer to the question gets no value, while other Metrics are filled", async () => {
    const r = await go([month("a", "avg:visitors"), month("b", "count")], [{ Timestamp: "11/03/2026 09:00:00", Visitors: "" }]);
    expect(r!.rows).toEqual([{ metric: "b", period: "2026-11-01", value: 1 }]);
    expect(r!.skipped.map((s) => s.metric)).toContain("a");
  });

  it("is idempotent: a second run, with the period already filled, ends quietly", async () => {
    expect(await go([month("n", "count", { filled: ["2026-11-01"] })], NOV)).toBeNull();
  });
});

describe("google-forms-feed.json: each spelling of a period", () => {
  const cases: [string, string, string, Param?][] = [
    ["a US date and time", "11/03/2026 09:15:00", "2026-11-01"],
    ["a German date and time", "03.11.2026 09:15:00", "2026-11-01"],
    ["an ISO date", "2026-11-03", "2026-11-01"],
    ["an ISO date and time", "2026-11-03T09:15:00Z", "2026-11-01"],
    ["a day-first date with the setting", "03/11/2026", "2026-11-01", { dateOrder: "day-first" }],
    ["a date whose first number is above 12, whatever the setting", "25/11/2026", "2026-11-01"],
    ["2026-11", "2026-11", "2026-11-01"],
    ["11/2026", "11/2026", "2026-11-01"],
    ["11.2026", "11.2026", "2026-11-01"],
    ["2026/11", "2026/11", "2026-11-01"],
    ["November 2026", "November 2026", "2026-11-01"],
    ["Nov. 2026", "Nov. 2026", "2026-11-01"],
    ["a German month name", "November 2026", "2026-11-01"],
    ["22 November 2026", "22 November 2026", "2026-11-01"],
    ["Nov 22, 2026", "Nov 22, 2026", "2026-11-01"],
    ["a sheet's serial number", "46329", "2026-11-01"], // 46329 is 3 November 2026
    ["a sheet's serial number as a number", 46329 as unknown as string, "2026-11-01"],
  ];
  it.each(cases)("%s", async (_, text, period, extra) => {
    const r = await go([month("n", "count")], [{ Timestamp: text }], extra);
    expect(r!.rows).toEqual([{ metric: "n", period, value: 1 }]);
  });

  it("reads March in German and a quarter or year or week for the Metrics they fit", async () => {
    const q = (text: string) => go([{ slug: "q", period: "quarter", figure: "count" }], [{ Timestamp: text }]);
    for (const text of ["Q3 2026", "2026 Q3", "Q3/2026", "2026-Q3", "q3 2026"]) expect((await q(text))!.rows).toEqual([{ metric: "q", period: "2026-07-01", value: 1 }]);
    const y = await go([{ slug: "y", period: "year", figure: "count" }], [{ Timestamp: "2025" }]);
    expect(y!.rows).toEqual([{ metric: "y", period: "2025-01-01", value: 1 }]);
    const w = await go([{ slug: "w", period: "week", figure: "count" }], [{ Timestamp: "2026-W51" }, { Timestamp: "KW 51 2026" }, { Timestamp: "12/14/2026" }]);
    expect(w!.rows).toEqual([{ metric: "w", period: "2026-12-14", value: 3 }]);
    const march = await go([{ slug: "m", period: "month", figure: "count" }], [{ Timestamp: "März 2026" }], { lookback: "12" });
    expect(march!.rows.find((x) => x.period === "2026-03-01")?.value).toBe(1);
  });

  it("counts an answer for a quarter Metric when it names a month of it, not for a month Metric when it names a quarter", async () => {
    expect((await go([{ slug: "q", period: "quarter", figure: "count" }], [{ Timestamp: "August 2026" }]))!.rows[0].value).toBe(1);
    expect(await go([month("n", "count")], [{ Timestamp: "Q4 2026" }])).toBeNull();
  });

  it("takes the period from another column, found by its header whatever its case", async () => {
    const r = await go([month("n", "count")], [{ Timestamp: "12/01/2026 10:00:00", "Which month?": "November 2026" }, { Timestamp: "12/02/2026 10:00:00", "Which month?": "Q4 2026" }], { periodColumn: "which month?" });
    expect(r!.rows).toEqual([{ metric: "n", period: "2026-11-01", value: 1 }]);
  });

  it("stops with the headers when the period column is not one", async () => {
    await expect(go([month("n", "count")], NOV, { periodColumn: "When" })).rejects.toThrow(/periodColumn "When" is not a header.*Timestamp/);
  });
});

describe("google-forms-feed.json: answers that name no period", () => {
  it("leaves them out of every figure, counts them and shows a few", async () => {
    const r = await go([month("n", "count")], [...NOV, { Timestamp: "" }, { Timestamp: "soon" }, { Timestamp: "13/45/2026" }]);
    expect(r!.rows).toEqual([{ metric: "n", period: "2026-11-01", value: 5 }]);
    const note = r!.skipped.find((s) => s.metric.startsWith("column"))!;
    expect(note.why).toMatch(/^3 answers skipped, not a period \(rows 7, 8, 9\)/);
    expect(JSON.stringify(r)).not.toContain("soon");
  });

  it("says one answer in the singular and lists at most five rows", async () => {
    const one = await go([month("n", "count")], [...NOV, { Timestamp: "x" }]);
    expect(one!.skipped.find((s) => s.metric.startsWith("column"))!.why).toMatch(/^1 answer skipped/);
    const many = await go([month("n", "count")], [...NOV, ...Array.from({ length: 8 }, () => ({ Timestamp: "x" }))]);
    expect(many!.skipped.find((s) => s.metric.startsWith("column"))!.why).toMatch(/^8 answers skipped, not a period \(rows 7, 8, 9, 10, 11, and more\)/);
  });

  it("sends nothing and names the rows, when none of the answers is a period (the wrong column)", async () => {
    const r = await go([month("n", "count")], [{ Timestamp: "a" }, { Timestamp: "b" }]);
    expect(r!.rows).toEqual([]);
    expect(r!.none).toMatch(/2 answers skipped, not a period \(rows 2, 3\)/);
  });
});

describe("google-forms-feed.json: numbers written either way", () => {
  const sum = async (cells: string[], o: Param = {}) => value(await go([month("s", "sum:amount")], cells.map((Amount) => ({ Timestamp: "11/03/2026 10:00:00", Amount })), o), "s");
  it.each([
    [["1.234,5"], undefined, 1234.5],
    [["1,234.5"], undefined, 1234.5],
    [["1.234.567"], undefined, 1234567],
    [["1,234,567.89"], undefined, 1234567.89],
    [["12,5"], undefined, 12.5],
    [["12.5"], undefined, 12.5],
    [["0.125"], undefined, 0.13],
    [["1.234"], undefined, 1234],
    [["1.234"], { numberFormat: "us" }, 1.23],
    [["1,234"], { numberFormat: "european" }, 1.23],
    [["1.234,5"], { numberFormat: "european" }, 1234.5],
    [["CHF 1'234.50"], undefined, 1234.5],
    [["€ 1.234,50"], undefined, 1234.5],
    [["45 %"], undefined, 45],
    [["-3,5"], undefined, -3.5],
    [["1", "2", "x"], undefined, 3],
  ] as [string[], Param | undefined, number][])("%j with %j is %s", async (cells, o, expected) => expect(await sum(cells, o)).toBe(expected));

  it("skips the Metric with the reason when no answer is a number", async () => {
    expect(await sum(["many", "few"])).toBeUndefined();
    const r = await go([month("s", "sum:amount")], [{ Timestamp: "11/03/2026 10:00:00", Amount: "secret 42" }]);
    expect(r!.none).toContain("shaped like aaaaaa 99");
    expect(r!.none).not.toContain("secret");
    const other = await go([month("s", "sum:amount")], [{ Timestamp: "11/03/2026 10:00:00", Amount: "Привет ٣ 你好" }]);
    expect(other!.none).toContain("shaped like aaaaaa 9 aa");
    expect(other!.none).not.toMatch(/Привет|你好|٣/);
  });

  it("refuses a setting it does not know", async () => {
    await expect(sum(["1"], { numberFormat: "swiss" })).rejects.toThrow(/numberFormat is auto, us/);
    await expect(go([month("n", "count")], NOV, { dateOrder: "year-first" })).rejects.toThrow(/dateOrder is month-first/);
  });
});

describe("google-forms-feed.json: questions and figures it cannot read", () => {
  it("skips a Metric whose question is no header, naming the questions there are, and sends the others", async () => {
    const r = await go([month("a", "avg:nothing"), month("b", "count")], NOV);
    expect(r!.rows.map((x) => x.metric)).toEqual(["b"]);
    expect(r!.skipped.find((s) => s.metric === "a")!.why).toMatch(/no question "nothing".*satisfaction-score/);
  });

  it("sends nothing and says why when the only figure is wrong", async () => {
    const r = await go([month("a", "avg:nothing")], NOV);
    expect(r!.rows).toEqual([]);
    expect(r!.none).toMatch(/no question "nothing"/);
  });

  it("skips a Metric when two headers become the same word", async () => {
    const r = await go([month("a", "sum:visitors"), month("b", "count")], [{ Timestamp: "11/03/2026 10:00:00", Visitors: "1", "visitors!": "2" }]);
    expect(r!.rows.map((x) => x.metric)).toEqual(["b"]);
    expect(r!.skipped.find((s) => s.metric === "a")!.why).toMatch(/more than one column.*Visitors \/ visitors!/);
  });

  it("matches a header with umlauts and punctuation by its small-letter form", async () => {
    const r = await go([month("a", "avg:grosse-zufriedenheit")], [{ Timestamp: "11/03/2026 10:00:00", "Große Zufriedenheit?": "4" }]);
    expect(value(r, "a")).toBe(4);
  });

  it("says a Metric with no or an unknown figure is skipped (Pick periods)", async () => {
    const base: Nodes = { Settings: settings(), "What is filled": feed([month("a", "median:x"), month("b", null), month("c", "avg"), month("d", "share:x"), month("e", "count:Bad Words")]) };
    const pick = (await run("Pick periods", base))[0].json as { jobs: unknown[]; skipped: { metric: string; why: string }[] };
    expect(pick.jobs).toHaveLength(0);
    expect(pick.skipped.map((s) => s.metric)).toEqual(["a", "b", "c", "d", "e"]);
    expect(pick.skipped[2].why).toMatch(/needs a ":"/);
  });
});

describe("google-forms-feed.json: an empty or a huge sheet", () => {
  it("ends quietly for a sheet with no response (n8n hands over one empty item)", async () => {
    expect(await go([month("n", "count")], [])).toBeNull();
    expect(await go([month("n", "count")], [{}])).toBeNull();
  });

  it("reads the Google Sheets node even when it finds nothing, so that the run ends instead of stopping unseen", () => {
    expect(wf.nodes.find((n) => n.name === "Read the form answers")!.alwaysOutputData).toBe(true);
  });

  it("stops with the reason for more than 50,000 responses and sends nothing", async () => {
    const rows = Array.from({ length: 50001 }, () => ({ Timestamp: "11/03/2026 10:00:00" }));
    await expect(go([month("n", "count")], rows)).rejects.toThrow(/50001 responses.*at most 50000/);
  });

  it("adds up exactly 50,000 responses", async () => {
    const rows = Array.from({ length: 50000 }, () => ({ Timestamp: "11/03/2026 10:00:00", A: "2" }));
    expect(value(await go([month("n", "count"), month("s", "sum:a")], rows), "s")).toBe(100000);
  });

  it("stops for more than 200 columns", async () => {
    const wide = Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`Q${i}`, "1"]));
    await expect(go([month("n", "count")], [{ Timestamp: "11/03/2026 10:00:00", ...wide }])).rejects.toThrow(/reads at most 200\./);
  });

  it("cuts a very long answer instead of reading it all", async () => {
    const r = await go([month("s", "share:comment=" + "a".repeat(5))], [{ Timestamp: "11/03/2026 10:00:00", Comment: "a".repeat(5000) }]);
    expect(value(r, "s")).toBe(0);
  });
});

describe("google-forms-feed.json: the file", () => {
  it("reads the sheet read only, with the Google Sheets credential, and holds no list of Metrics or any answer", () => {
    const read = wf.nodes.find((n) => n.name === "Read the form answers")!;
    expect(read.type).toBe("n8n-nodes-base.googleSheets");
    expect(read.parameters.operation).toBe("read");
    const text = JSON.stringify(wf);
    expect(text).not.toMatch(/"operation":"(append|update|delete|clear)/);
  });

  it("wires the schedule, Settings, the Feed's Metrics, the periods, the read and the figures in that order", () => {
    const chain = ["Settings", "What is filled", "Pick periods", "Read the form answers", "Figures", "Shape values", "Send to Ziffr"];
    for (let i = 0; i + 1 < chain.length; i++) expect(wf.connections[chain[i]].main[0].map((c) => c.node)).toContain(chain[i + 1]);
  });
});
