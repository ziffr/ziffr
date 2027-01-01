// The paid Analyses in the MCP tools (spec 0116, ticket 3; GLOSSARY: MCP Server, Method, Analysis): a question outside the plan
// comes back as the plan sentence, a readable tool answer and no crash, and the list's "Business" mark reaches the assistant.
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Ziffr } from "@ziffr/sdk";
import { createServer } from "../src/server.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const SENTENCE = "Your plan does not include this analysis. Team has Where is it going?, Will we reach the Target?, Is this normal? and Do they move together?; Business and the Trial have all 16 questions.";

async function connect(answer: (url: URL) => Response) {
  const sdk = new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", maxRetries: 0, fetch: async (input) => answer(new URL(String(input))) });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(sdk).connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  cleanups.push(() => client.close());
  return async (name: string, args: Record<string, unknown>) => {
    const r = await client.callTool({ name, arguments: args });
    return { isError: r.isError === true, text: (r.content as { text: string }[])[0].text };
  };
}

describe("run_analysis on a plan without the paid questions", () => {
  it("answers the plan sentence as it is, as a tool answer with no stack and no advice about connections", async () => {
    const call = await connect(() => Response.json({ error: { code: "forbidden", message: SENTENCE } }, { status: 403 }));
    const r = await call("run_analysis", { method: "lag", slots: { held: ["visits"], drivers: ["revenue"] } });
    expect(r.isError).toBe(true);
    expect(r.text).toBe(SENTENCE);
    expect(r.text).not.toContain("takeaway");
    expect(r.text).not.toContain("Not allowed");
  });

  it("still words another refusal as before", async () => {
    const call = await connect(() => Response.json({ error: { code: "forbidden", message: "Something else." } }, { status: 403 }));
    const r = await call("run_analysis", { method: "forecast", slots: { metric: ["visits"] } });
    expect(r.text).toContain("Not allowed: Something else.");
  });
});

describe("list_analyses", () => {
  it("passes the Business mark on, for the twelve only", async () => {
    const methods = [
      { id: "forecast", name: "Where is it going?", defaults: {} },
      { id: "lag", name: "Does A lead B?", defaults: {}, plan: "Business" },
    ];
    const call = await connect(() => Response.json({ metrics: [], groups: [{ want: "w", question: "q", methods }] }));
    const r = await call("list_analyses", { metrics: [] });
    const list = JSON.parse(r.text) as { groups: { methods: { id: string; plan?: string }[] }[] };
    expect(list.groups[0].methods.map((m) => [m.id, m.plan])).toEqual([["forecast", undefined], ["lag", "Business"]]);
  });
});
