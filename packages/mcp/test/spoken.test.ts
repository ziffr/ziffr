// What an assistant in a spoken conversation needs from the answers: when a changed Workflow asks next, where a person is
// added, and a schedule whose Due Date Ziffr chooses (GLOSSARY: Workflow, Due Date, Asking Schedule).
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Ziffr } from "@ziffr/sdk";
import { createServer } from "../src/server.js";

/** Calls one tool against a Ziffr that answers from `routes` ("METHOD /path" to body). */
async function call(name: string, args: Record<string, unknown>, routes: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${new URL(String(input)).pathname.replace("/api/v1", "")}`;
    return key in routes ? Response.json(routes[key]) : Response.json({ error: { code: "not_found", message: key } }, { status: 404 });
  };
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(new Ziffr({ url: "https://ziffr.example/", accessKey: "zk_test", fetch, maxRetries: 0 })).connect(a);
  await client.connect(b);
  const result = await client.callTool({ name, arguments: args });
  await client.close();
  expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
  return result.structuredContent as Record<string, unknown>;
}

describe("spoken conversations", () => {
  it("says when a changed Workflow asks next, and who", async () => {
    const answer = await call("update_workflow", { id: 7, asking: { hour: 9, days: { kind: "weekdays" } } }, {
      "PATCH /workflows/7": { id: 7, used_by: [{ slug: "cars", name: "Cars" }] },
      "GET /metrics/cars": { slug: "cars", name: "Cars", url: "https://ziffr.example/metrics/cars", workflow: { id: 7 }, sources: ["form"], next_asked: { day: "2026-12-28", hour: 9, time_zone: "Europe/Berlin" } },
      "GET /metrics/cars/submitters": { items: [{ id: "p1", name: "Sam" }] },
      "GET /workspace": { reached_by: ["email"] },
    });
    expect(answer.next_ask).toBe("The next ask is on Monday, 28 December 2026 at 09:00 (Europe/Berlin).");
    expect(answer.who_is_asked).toContain("Sam is asked by email");
  });

  it("says where a person is added", async () => {
    const answer = await call("list_people", {}, { "GET /people": { items: [], next: null } });
    expect(answer.adding_someone).toContain('"Invite" on the People tab (https://ziffr.example/team)');
    expect(answer.adding_someone).toContain('"Add contact" on the Contacts tab (https://ziffr.example/team?tab=contacts)');
  });
});
