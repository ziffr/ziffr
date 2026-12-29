// The tool submit_value and "which period" (spec 0077, #1519; GLOSSARY: MCP Server): with no period it asks Ziffr to be
// asked, passes the two periods on for the user to choose, and still works against a Ziffr that does not know the field.
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Ziffr } from "@ziffr/sdk";
import { createServer } from "../src/server.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const RECORDED = { status: "recorded", period: "2026-12-01", value: 50, detail: "Recorded." };
const refusal = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

/** An MCP client of the server, whose Ziffr answers each submitted body; the bodies sent are kept. */
async function connect(answer: (body: Record<string, unknown>) => Response) {
  const sent: Record<string, unknown>[] = [];
  const ziffr = new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", maxRetries: 0, fetch: async (_url, init) => {
    if (init?.method !== "POST") return refusal(404, "not_found", "Not found.");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    sent.push(body);
    return answer(body);
  } });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(ziffr).connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  cleanups.push(() => client.close());
  const submit = (args: Record<string, unknown>) => client.callTool({ name: "submit_value", arguments: { slug: "revenue", value: 50, ...args } });
  return { submit, sent };
}

describe("submit_value and which period", () => {
  it("asks to be asked when no period is named, and tells the assistant to ask the user", async () => {
    const { submit, sent } = await connect(() => refusal(422, "which_period", "Nothing was recorded. November 2026 or December 2026?"));
    const res = await submit({});
    expect(sent).toEqual([{ value: 50, ask_which_period: true }]);
    expect(res.isError).toBe(true);
    expect((res.content as { text: string }[])[0].text).toBe("Nothing was recorded. November 2026 or December 2026? Ask the user which of the two periods they mean; do not choose for them.");
  });

  it("sends a named period as it is", async () => {
    const { submit, sent } = await connect(() => Response.json(RECORDED, { status: 201 }));
    expect((await submit({ period: "2026-12-01" })).isError).toBeFalsy();
    expect(sent).toEqual([{ value: 50, period: "2026-12-01", ask_which_period: true }]);
  });

  it("sends the value as before to a Ziffr that does not know the field", async () => {
    const { submit, sent } = await connect((body) => ("ask_which_period" in body ? refusal(400, "invalid_request", "request: Unrecognized key: \"ask_which_period\"") : Response.json(RECORDED, { status: 201 })));
    expect((await submit({})).isError).toBeFalsy();
    expect(sent).toEqual([{ value: 50, ask_which_period: true }, { value: 50 }]);
  });
});
