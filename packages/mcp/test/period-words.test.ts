// Period words in the MCP tools (spec 0077, #1558; GLOSSARY: MCP Server, Period): the user's word goes to Ziffr as it
// is, never as a date the server worked out, and a Ziffr that takes only dates is answered with a fallback or a refusal
// that records nothing.
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Ziffr } from "@ziffr/sdk";
import { createServer } from "../src/server.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const RECORDED = { status: "recorded", period: "2026-11-23", value: 40, detail: "Recorded." };
const refusal = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });
// What a Ziffr older than the words answers: the request's shape is refused before anything happens.
const OLD = () => refusal(400, "invalid_request", "period: A date as YYYY-MM-DD.");

type Sent = { method: string; url: URL; body: Record<string, unknown> | null; key: string | null };

/** An MCP client of the server; `ziffr` answers each call to a Metric's values or Thread, and the calls are kept. */
async function connect(ziffr: (sent: Sent) => Response) {
  const sent: Sent[] = [];
  const sdk = new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", maxRetries: 0, fetch: async (input, init) => {
    const url = new URL(String(input));
    if (!/\/(observations|undo|thread)$/.test(url.pathname)) return refusal(404, "not_found", "Not found.");
    const one: Sent = { method: init?.method ?? "GET", url, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null, key: new Headers(init?.headers).get("idempotency-key") };
    sent.push(one);
    return ziffr(one);
  } });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(sdk).connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  cleanups.push(() => client.close());
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: { slug: "revenue", ...args } });
    return { isError: result.isError === true, text: (result.content as { text: string }[])[0].text };
  };
  return { call, sent };
}

describe("period words", () => {
  it("passes the user's word on as it is, with no date of its own and no second question", async () => {
    const { call, sent } = await connect(() => Response.json(RECORDED, { status: 201 }));
    expect((await call("submit_value", { value: 40, period: "last_week" })).isError).toBe(false);
    expect(sent.map((s) => s.body)).toEqual([{ value: 40, period: "last_week", ask_which_period: true }]);
  });

  it("refuses a word it does not know before anything is sent", async () => {
    const { call, sent } = await connect(() => Response.json(RECORDED, { status: 201 }));
    expect((await call("submit_value", { value: 40, period: "next_week" })).isError).toBe(true);
    expect(sent).toEqual([]);
  });

  it("passes on the refusal of a word of another unit", async () => {
    const said = "Nothing was recorded. \"last_week\" names a week, but Revenue takes one value a month.";
    const { call, sent } = await connect(() => refusal(422, "unprocessable", said));
    const result = await call("submit_value", { value: 40, period: "last_week" });
    expect(result.isError).toBe(true);
    expect(result.text).toContain(said);
    expect(sent).toHaveLength(1);
  });

  it("asks for the date when an older Ziffr takes none of the words", async () => {
    const { call, sent } = await connect(OLD);
    const result = await call("submit_value", { value: 40, period: "last" });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Nothing was recorded.");
    expect(result.text).toContain("Ask the user which date");
    expect(sent).toHaveLength(1);
  });

  it("sends \"current\" to an older Ziffr as no period, under the same Idempotency-Key", async () => {
    const { call, sent } = await connect((s) => (s.body?.period ? OLD() : Response.json(RECORDED, { status: 201 })));
    expect((await call("submit_value", { value: 40, period: "current", idempotency_key: "k1" })).isError).toBe(false);
    expect(sent.map((s) => [s.body, s.key])).toEqual([[{ value: 40, period: "current", ask_which_period: true }, "k1"], [{ value: 40 }, "k1"]]);
  });

  it("leaves an older Ziffr's refusal of a date as it is", async () => {
    const { call, sent } = await connect(() => refusal(400, "invalid_request", "period: Not a real date."));
    expect((await call("submit_value", { value: 40, period: "2026-02-31" })).text).toContain("Not a real date.");
    expect(sent).toHaveLength(1);
  });

  it("undoes and reads a Thread by a word, and asks for the date on an older Ziffr", async () => {
    const newer = await connect((s) => (s.method === "POST" ? Response.json({ metric: "revenue", period: "2026-11-23", empty: true, value: null }) : Response.json({ items: [] })));
    expect((await newer.call("undo_value", { period: "last_week" })).text).toContain("2026-11-23");
    await newer.call("get_thread", { period: "last_week" });
    expect(newer.sent[0].body).toEqual({ period: "last_week" });
    expect(newer.sent.at(-1)?.url.searchParams.get("period")).toBe("last_week");

    const older = await connect(OLD);
    expect((await older.call("undo_value", { period: "current" })).text).toContain("Nothing was undone.");
    expect((await older.call("get_thread", { period: "last_week" })).text).toContain("Nothing was read.");
    expect(older.sent).toHaveLength(2);
  });
});
