// The Metric of a value in the user's own words (spec 0077, #1548; GLOSSARY: MCP Server, Other Name): submit_value and
// submit_values record only when exactly one Metric fits, answer with the choices when several do, name no Metric when
// none does, and against an older Ziffr without the lookup say that nothing was recorded.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Ziffr } from "@ziffr/sdk";
import { describe, expect, it } from "vitest";
import { createServer } from "../src/server.js";

const choice = (slug: string, name: string) => ({ slug, name, unit: "kcal", period: "day" });
/** What each set of words fits in this Ziffr. */
const FITS: Record<string, ReturnType<typeof choice>[]> = {
  kcal: [choice("calories", "Calories")],
  energy: [choice("calories-eaten", "Calories eaten"), choice("calories-burned", "Calories burned")],
};

const OFFER = { text: "Create a new Metric “Weight”?", metric: { name: "Weight", unit: "", format: "number", period: "day", submission_rule: "overwrite", submit: true } };

/** A client of a server whose Ziffr knows FITS, offers a new Metric for "weight", or answers the lookup with this status. */
async function connected(lookup = 200) {
  const sent: { path: string; body: unknown }[] = [];
  const fetcher = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (init?.method === "POST") sent.push({ path: url.pathname, body });
    if (url.pathname === "/api/v1/metric-matches") {
      if (lookup !== 200) return Response.json({ error: { code: lookup === 404 ? "not_found" : "forbidden", message: lookup === 404 ? "No such endpoint." : "This key may not do that: it lacks the scope metrics:read." } }, { status: lookup });
      return Response.json({ matches: (body.words as string[]).map((words) => ({ words, metrics: FITS[words] ?? [], ...(words === "weight" ? { offer: OFFER } : {}) })) });
    }
    if (url.pathname === "/api/v1/observations") return Response.json({ results: (body.items as { metric: string; value: number }[]).map((i) => ({ metric: i.metric, status: "recorded", period: "2026-11-30", value: i.value, detail: "Recorded." })), replayed: false });
    if (url.pathname.endsWith("/observations")) return Response.json({ status: "recorded", period: "2026-11-30", value: body.value, replayed: false }, { status: 201 });
    return Response.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
  }) as typeof fetch;
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(new Ziffr({ url: "http://ziffr.test", accessKey: "key", fetch: fetcher, maxRetries: 0 })).connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  const call = async (name: "submit_value" | "submit_values" | "create_metric", args: Record<string, unknown>) => {
    const r = await client.callTool({ name, arguments: args });
    return { isError: Boolean(r.isError), text: (r.content as { text: string }[])[0]!.text, data: r.structuredContent as Record<string, unknown> | undefined };
  };
  return { call, sent };
}

const paths = (sent: { path: string }[]) => sent.map((s) => s.path);

describe("submit_value with the user's words", () => {
  it("records at once where exactly one Metric fits, and says which took it", async () => {
    const t = await connected();
    const r = await t.call("submit_value", { metric_words: "kcal", value: 1233, period: "yesterday" });
    expect(r.isError).toBe(false);
    expect(paths(t.sent)).toEqual(["/api/v1/metric-matches", "/api/v1/metrics/calories/observations"]);
    expect(r.data).toMatchObject({ status: "recorded", value: 1233, metric: "calories", metric_name: "Calories" });
  });

  it("answers with the choices where two fit, and records nothing", async () => {
    const t = await connected();
    const r = await t.call("submit_value", { metric_words: "energy", value: 500 });
    expect(r.data).toMatchObject({ status: "which_metric", metric_words: "energy", choices: FITS.energy });
    expect(r.data?.note).toContain("do not choose for them");
    expect(paths(t.sent)).toEqual(["/api/v1/metric-matches"]);
  });

  it("names no Metric where none fits, and records nothing", async () => {
    const t = await connected();
    const r = await t.call("submit_value", { metric_words: "steps", value: 500 });
    expect(r.data).toMatchObject({ status: "no_metric", metric_words: "steps" });
    expect(r.data).not.toHaveProperty("choices");
    expect(r.text).not.toContain("Calories");
    expect(paths(t.sent)).toEqual(["/api/v1/metric-matches"]);
  });

  it.each([[404, "older version"], [403, "lacks the scope metrics:read"]])("records nothing when the lookup answers %i", async (status, why) => {
    const t = await connected(status);
    const r = await t.call("submit_value", { metric_words: "kcal", value: 1 });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("Nothing was recorded.");
    expect(r.text).toContain(why);
    expect(paths(t.sent)).toEqual(["/api/v1/metric-matches"]);
  });

  it("takes a slug or words, never both or neither, and a slug needs no lookup", async () => {
    const t = await connected(404);
    for (const args of [{ value: 1 }, { value: 1, slug: "calories", metric_words: "kcal" }]) {
      const r = await t.call("submit_value", args);
      expect(r.isError).toBe(true);
      expect(r.text).toContain("exactly one of the two");
      expect((await t.call("submit_values", { values: [args] })).isError).toBe(true);
    }
    expect(t.sent).toEqual([]);
    expect((await t.call("submit_value", { slug: "calories", value: 1 })).isError).toBe(false);
    expect(paths(t.sent)).toEqual(["/api/v1/metrics/calories/observations"]);
  });
});

describe("submit_values with the user's words", () => {
  const values = [{ metric_words: "energy", value: 1 }, { metric_words: "kcal", value: 2 }, { metric_words: "steps", value: 3 }, { slug: "orders", value: 4 }];

  it("looks all words up at once, sends what is clear and answers the rest in its place", async () => {
    const t = await connected();
    const r = await t.call("submit_values", { values });
    expect(t.sent).toEqual([
      { path: "/api/v1/metric-matches", body: { words: ["energy", "kcal", "steps"] } },
      { path: "/api/v1/observations", body: { items: [{ metric: "calories", value: 2 }, { metric: "orders", value: 4 }], ask_which_period: true } },
    ]);
    expect(r.data?.results).toMatchObject([
      { status: "which_metric", metric_words: "energy", choices: FITS.energy },
      { status: "recorded", metric: "calories", metric_name: "Calories", value: 2 },
      { status: "no_metric", metric_words: "steps" },
      { status: "recorded", metric: "orders", value: 4 },
    ]);
    expect(r.data?.note).toContain("do not choose for them");
    expect(r.data?.note).toContain("Send only those again");
  });

  it("sends nothing when no value settles on a Metric", async () => {
    const t = await connected();
    const r = await t.call("submit_values", { values: [values[0], values[2]] });
    expect(paths(t.sent)).toEqual(["/api/v1/metric-matches"]);
    expect(r.data?.results).toMatchObject([{ status: "which_metric" }, { status: "no_metric" }]);
  });
});

describe("words that fit no Metric but may become one", () => {
  it("carries the offer, which create_metric takes after a yes", async () => {
    const t = await connected();
    const r = await t.call("submit_value", { metric_words: "weight", value: 74.5 });
    expect(r.data).toMatchObject({ status: "no_metric", offer: { ask: OFFER.text, create_metric: { ...OFFER.metric, decimals: 1, first_value: { value: 74.5, period: "today" } } } });
    expect(r.data?.note).toContain("Only after a clear yes");
    expect(paths(t.sent)).toEqual(["/api/v1/metric-matches"]);
    await t.call("create_metric", (r.data!.offer as { create_metric: Record<string, unknown> }).create_metric);
    expect(t.sent.at(-1)).toMatchObject({ path: "/api/v1/metrics", body: { name: "Weight", unit: "", decimals: 1, submit: true } });
  });

  it("carries it for a row of several values", async () => {
    const t = await connected();
    const r = await t.call("submit_values", { values: [{ metric_words: "weight", value: 75 }] });
    expect(r.text).toContain("\"first_value\"");
    expect(r.text).toContain("Only after a clear yes");
    expect(paths(t.sent)).toEqual(["/api/v1/metric-matches"]);
  });

  it("offers nothing for a value with a period or a note", async () => {
    const t = await connected();
    const one = await t.call("submit_value", { metric_words: "weight", value: 75, period: "yesterday" });
    expect(one.data).toMatchObject({ status: "no_metric" });
    expect(one.data).not.toHaveProperty("offer");
    expect(one.data?.note).not.toContain("create_metric once");
    const row = await t.call("submit_values", { values: [{ metric_words: "weight", value: 75, note: "after breakfast" }] });
    expect(row.text).toContain("no_metric");
    expect(row.text).not.toContain("first_value");
  });
});
