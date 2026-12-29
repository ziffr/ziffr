/** The Zendesk Automation Template (Connector for a Feed): what it asks Zendesk's search, what it refuses, and the rows it makes, run against made-up answers. */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { repoFile } from "./test/repo-file";

type Item = { json: Record<string, unknown> };
const wf = JSON.parse(readFileSync(repoFile("docs/automations/zendesk-feed.json"), "utf8")) as { nodes: { name: string; type: string; parameters: Record<string, unknown> }[] };
const node = (name: string) => wf.nodes.find((n) => n.name === name)!;

class Clock extends Date {
  constructor(...a: unknown[]) { super(...((a.length ? a : ["2026-10-05T12:00:00Z"]) as [string])); }
  static override now() { return Date.parse("2026-10-05T12:00:00Z"); }
}
function run(name: string, nodes: Record<string, Item[]>): Promise<Item[]> {
  const $ = (n: string) => ({ first: () => nodes[n][0], all: () => nodes[n] });
  return vm.runInNewContext(`(async function(){${node(name).parameters.jsCode as string}})()`, { $, Date: Clock, Intl, console: { log: () => {} } });
}
const settings = { ziffrUrl: "https://ziffr.example", instanceUrl: "https://acme.zendesk.com", timeZone: "Europe/Berlin", closingDays: "2", lookback: "1" };
const month = (slug: string, figure: string) => ({ slug, period: "month", current: "2026-10-01", filled: [], figure });
const FIGURES = ["tickets-opened", "tickets-solved", "tickets-open", "tickets-open-high", "satisfaction-good", "satisfaction-bad"];

/** The control questions as a Zendesk that takes every date answers them: nothing from before 1971, something from 1971 on. */
const nothing = (q: string) => /<(1970-12-31|1971-01-01)T/.test(q);
const something = (q: string) => />=(1970-12-31|1971-01-01)T/.test(q);
const working = (rest: (q: string) => unknown) => (q: string) => (nothing(q) ? 0 : something(q) ? 9 : rest(q));

/** One run up to the rows: the fake answers every search of "Questions" with what `answer` says for its query. */
async function go(metrics: object[], answer: (query: string) => unknown = working(() => 4), extra: Partial<typeof settings> = {}, tickets: (page: Record<string, unknown>) => Record<string, unknown> = () => ({ results: [], metric_sets: [] }), mode = "state") {
  const nodes: Record<string, Item[]> = { Settings: [{ json: { ...settings, ...extra } }], "What is filled": [{ json: { name: "f", update_mode: mode, year_start_month: 1, metrics: { items: metrics, next: null } } }] };
  nodes["Pick periods"] = await run("Pick periods", nodes);
  nodes.Questions = await run("Questions", nodes);
  const queries = nodes.Questions.map((i) => i.json.query as string);
  nodes["Read totals"] = queries.map((q) => ({ json: { count: answer(q) } }));
  nodes["Reply pages"] = await run("Reply pages", nodes);
  nodes["Read first replies"] = nodes["Reply pages"].map((i) => ({ json: tickets(i.json) }));
  const figures = await run("Figures", nodes);
  return { queries, figures: figures[0]?.json as { rows: Record<string, unknown>[]; skipped: { metric: string; why: string }[] } | undefined, nodes };
}

describe("zendesk-feed", () => {
  it("sends the token only to zendesk.com, follows no redirect and holds no secret", () => {
    const url = String(node("Read totals").parameters.url);
    const at = (instanceUrl: string) => vm.runInNewContext(url.slice(3, -2), { $: () => ({ first: () => ({ json: { instanceUrl } }) }) });
    expect(at("https://acme.zendesk.com/")).toBe("https://acme.zendesk.com/api/v2/search/count");
    for (const bad of ["http://acme.zendesk.com", "https://acme.zendesk.com.evil.example", "https://evil.example/acme.zendesk.com", "https://acme.zendesk.com@evil.example", "https://a.b.zendesk.com", "https://zendesk.com"]) expect(at(bad)).toBe("");
    expect(node("Read totals").parameters.options).toMatchObject({ redirect: { redirect: { followRedirects: false } } });
    expect(JSON.stringify(wf)).not.toMatch(/client_secret|clientSecret|Bearer [A-Za-z0-9]/);
  });

  it("asks counts of tickets only, with the period's instants in the Settings' time zone", async () => {
    const { queries, figures } = await go(FIGURES.map((f) => month(f, f)));
    expect(figures!.rows.map((r) => r.metric)).toEqual(FIGURES);
    expect(figures!.rows.every((r) => r.value === 4)).toBe(true);
    const range = "solved>=2026-08-31T22:00:00Z solved<2026-09-30T22:00:00Z";
    expect(queries).toContain(`type:ticket ${range}`);
    expect(queries).toContain("type:ticket created>=2026-08-31T22:00:00Z created<2026-09-30T22:00:00Z");
    expect(queries).toContain("type:ticket status<solved");
    expect(queries).toContain("type:ticket status<solved priority:high priority:urgent");
    expect(queries).toContain(`type:ticket ${range} satisfaction:good satisfaction:goodwithcomment`);
    expect(queries).toContain(`type:ticket ${range} satisfaction:bad satisfaction:badwithcomment`);
    for (const q of queries) expect(q.startsWith("type:ticket")).toBe(true);
    // The period ended more than the closing days ago only for later runs; on 5 October the backlog is already late.
    expect(figures!.rows.find((r) => r.metric === "tickets-open")).toMatchObject({ note: expect.stringContaining("Approximate") });
  });

  it("restricts to one group and never lets a figure text into a search", async () => {
    const own = await go([month("a", "tickets-open:group=360001234567")]);
    expect(own.queries).toContain("type:ticket group:360001234567 status<solved");
    const bad = await go([month("a", "tickets-open:group=1 status:closed"), month("b", "tickets-open:group=abc"), month("c", "tickets-open:brand=1"), month("d", "type:user")]);
    expect(bad.queries.join(" ")).not.toMatch(/closed|abc|brand|user/);
    expect(bad.figures).toBeUndefined(); // no row, and nothing was asked about these Metrics
    expect((bad.nodes["Pick periods"][0].json.skipped as { metric: string }[]).map((s) => s.metric)).toEqual(["a", "b", "c", "d"]);
  });

  it("sends 0 only when such tickets exist at other times", async () => {
    const quiet = await go([month("a", "satisfaction-bad")], working((q) => (q.includes("solved>=") ? 0 : 3)));
    expect(quiet.figures!.rows).toMatchObject([{ value: 0 }]);
    const none = await go([month("a", "satisfaction-bad")], () => 0);
    expect(none.figures!.rows).toEqual([]);
    expect(none.figures!.skipped[0].why).toContain("not 0");
  });

  it("sends nothing for a figure when Zendesk does not take a date as it was written, and says which", async () => {
    // Left out, the condition matches everything, also "before 1971".
    const left = await go([month("a", "tickets-opened"), month("b", "tickets-open")], (q) => (nothing(q) && q.includes("created<") ? 7 : working(() => 4)(q)));
    expect(left.figures!.rows.map((r) => r.metric)).toEqual(["b"]);
    expect(left.figures!.skipped[0].why).toContain('did not apply the condition on "created"');
    // Not understood, it matches nothing: no 0 is filed.
    const none = await go([month("a", "tickets-solved")], (q) => (q.includes("solved") && /[<>]/.test(q.replace("status<solved", "")) ? 0 : 4));
    expect(none.figures!.rows).toEqual([]);
    expect(none.figures!.skipped[0].why).toContain('matched no ticket with a "solved" date');
    // The controls are asked in the same group and rating.
    const own = await go([month("a", "satisfaction-good:group=360001234567")]);
    expect(own.queries.filter((q) => something(q) || nothing(q)).every((q) => q.includes("group:360001234567") && q.includes("satisfaction:good"))).toBe(true);
  });

  it("fails on an answer that is not a count, and on another address", async () => {
    await expect(go([month("a", "tickets-opened")], () => undefined)).rejects.toThrow("count");
    await expect(go([month("a", "tickets-opened")], undefined, { instanceUrl: "https://evil.example" })).rejects.toThrow("instanceUrl");
  });

  const hours = (slug: string, rule = "average") => ({ ...month(slug, "first-reply-hours"), submission_rule: rule });
  /** A search answer of `n` tickets a page, each replied after `minutes(id)` (null: no reply yet). */
  const found = (total: number, minutes: (id: number) => number | null) => (p: Record<string, unknown>) => {
    const ids = Array.from({ length: total }, (_, i) => i + 1).slice(((p.page as number) - 1) * 100, (p.page as number) * 100);
    return { results: ids.map((id) => ({ id, description: "secret text" })), metric_sets: ids.map((id) => ({ ticket_id: id, reply_time_in_minutes: { calendar: minutes(id), business: 1 } })) };
  };

  it("sends one row of hours for each replied ticket, and nothing else of a ticket", async () => {
    const got = await go([hours("h"), month("o", "tickets-opened")], working(() => 250), {}, found(250, (id) => (id === 3 ? null : id === 2 ? 0 : 90)));
    expect(got.nodes["Reply pages"].map((i) => i.json.page)).toEqual([1, 2, 3]);
    expect(got.figures!.rows).toHaveLength(1 + 249);
    expect(got.figures!.rows.slice(0, 3)).toEqual([{ metric: "o", period: "2026-09-01", value: 250 }, { metric: "h", period: "2026-09-01", value: 1.5 }, { metric: "h", period: "2026-09-01", value: 0 }]);
    expect(JSON.stringify(got.figures)).not.toMatch(/secret|ticket_id/);
    // "Shape values" passes every row on: equal hours are not merged, Ziffr averages them.
    const shaped = await vm.runInNewContext(`(async function(){${node("Shape values").parameters.jsCode as string}})()`, { $: (n: string) => ({ first: () => got.nodes[n][0] }), $input: { first: () => ({ json: got.figures }) }, $execution: { id: "1" } });
    expect(shaped[0].json.items).toHaveLength(250);
  });

  it("sends no hours that would be wrong, and says why", async () => {
    const why = async (metrics: object[], count: number, tickets = found(count, () => 60), mode = "state") => {
      const got = await go(metrics, working(() => count), {}, tickets, mode);
      expect(got.figures!.rows).toEqual([]);
      return got.figures!.skipped[0].why;
    };
    expect(await why([hours("h", "overwrite")], 2)).toContain("average");
    // Hours that would be refused are not fetched: ticket texts come with them.
    for (const [metric, mode] of [[hours("h", "overwrite"), "state"], [hours("h"), "events"]] as const) {
      expect((await go([metric], working(() => 2), {}, found(2, () => 60), mode)).nodes["Reply pages"].map((i) => i.json.idle)).toEqual([true]);
    }
    expect(await why([hours("h")], 2, undefined, "events")).toContain("state");
    expect(await why([hours("h")], 3, found(2, () => 60))).toContain("counted 3");
    expect(await why([hours("h")], 2, (p) => ({ ...found(2, () => 60)(p), metric_sets: [] }))).toContain("no reply times");
    expect(await why([hours("h")], 2, found(2, () => null))).toContain("first reply");
    expect(await why([hours("h")], 1001)).toContain("1,000");
    expect(await why([hours("h")], 501)).toContain("500 rows");
    // The counts stay when the hours do not fit beside them.
    const full = await go([hours("h"), month("o", "tickets-opened")], working(() => 500), {}, found(500, () => 60));
    expect(full.figures!.rows.map((r) => r.metric)).toEqual(["o"]);
  });
});
