// The remote MCP Server at /mcp (spec 0023, ticket #139): an MCP client over Streamable HTTP, its requests handed
// to the route handler, against the local database. It offers exactly the local server's tools, and a credential
// reaches what the same Access Key reaches through the API, no more.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createAccessKey, revokeAccessKey } from "@ziffr/core/access-keys";
import type { Scope } from "@ziffr/core/actor";
import { removeMember } from "@ziffr/core/handover";
import { accessLogOf, workspace } from "@ziffr/core/test/db-fixtures";
import { createServer } from "@ziffr/mcp";
import { Ziffr } from "@ziffr/sdk";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { inProcessFetch, matchRoute, NOT_IN_PROCESS, ROUTES } from "@/lib/api-in-process";
import { remoteMcpEnabled } from "@/lib/remote-mcp";
import { POST, GET } from "./route";

const MCP = "http://localhost:3000/mcp";
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const before = process.env.ZIFFR_REMOTE_MCP;
beforeAll(() => { process.env.ZIFFR_REMOTE_MCP = "1"; });
afterAll(() => { process.env.ZIFFR_REMOTE_MCP = before; });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const text = (r: unknown) => (r as { content: { text: string }[] }).content[0].text;
const json = (r: unknown) => JSON.parse(text(r));

/** An MCP client whose HTTP requests go to the route handler, sending the credential as a real client does. */
async function remote(secret: string) {
  const transport = new StreamableHTTPClientTransport(new URL(MCP), {
    fetch: (url, init) => POST(new Request(url, init)),
    requestInit: { headers: { authorization: `Bearer ${secret}` } },
  });
  const client = new Client({ name: "test", version: "1" });
  await client.connect(transport);
  cleanups.push(() => client.close());
  return client;
}

async function setup(scopes: Scope[] = ["metrics:read", "values:submit"]) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ben = await w.person("member"); const sara = await w.person("owner");
  const orders = await w.metric(ben, { name: "Orders" }); await w.token(orders.id, ben);
  const hidden = await w.metric(sara, { name: "Payroll" });
  const key = await createAccessKey(w.actor(ben, "member"), { name: "Assistant", scopes, expiresOn: inDays(30) });
  return { w, ben, sara, orders, hidden, key };
}

const post = (body: unknown, headers: Record<string, string> = {}) => POST(new Request(MCP, {
  method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
}));
const initialize = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } };

describe("/mcp", () => {
  it("offers exactly the tools and resources of the local server", async () => {
    const { key } = await setup();
    const client = await remote(key.secret);
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(new Ziffr({ url: "http://localhost:3000", accessKey: key.secret, fetch: inProcessFetch })).connect(a);
    const local = new Client({ name: "local", version: "1" });
    await local.connect(b);
    cleanups.push(() => local.close());
    // Names, descriptions, input schemas and annotations: a tool is written once.
    expect((await client.listTools()).tools).toEqual((await local.listTools()).tools);
    expect((await client.listResourceTemplates()).resourceTemplates).toEqual((await local.listResourceTemplates()).resourceTemplates);
    expect(client.getServerVersion()).toEqual(local.getServerVersion());
    // The Starters too, filled in and refused the same way.
    expect((await client.listPrompts()).prompts.map((p) => p.name)).toEqual(["what_can_i_do", "my_week", "weekly_review", "how_did_we_do", "why_did_it_change", "will_we_make_it", "how_is_the_close_going", "answer_my_open_questions", "meeting_prep", "tidy_my_metrics", "record_values", "build_dashboard", "explain_metric", "start_tracking", "set_targets", "alert_me", "share_numbers", "move_definitions", "by_voice"]);
    expect((await client.listPrompts()).prompts).toEqual((await local.listPrompts()).prompts);
    const args = { name: "record_values", arguments: { text: "3 coffees today" } };
    expect(await client.getPrompt(args)).toEqual(await local.getPrompt(args));
    await expect(client.getPrompt({ name: "explain_metric", arguments: { metric: "x".repeat(121) } })).rejects.toThrow(/Invalid arguments/);
  });

  it("reads and submits through the API, logged in the key's Access Log", async () => {
    const { key, orders, hidden } = await setup();
    const client = await remote(key.secret);
    const metrics = json(await client.callTool({ name: "list_metrics", arguments: {} })).metrics;
    expect(metrics.map((m: { slug: string }) => m.slug)).toEqual([orders.slug]);
    expect(JSON.stringify(metrics)).not.toContain(hidden.slug);
    expect(json(await client.callTool({ name: "submit_value", arguments: { slug: orders.slug, value: 7, period: "2026-02-01" } }))).toMatchObject({ status: "recorded", value: 7 });
    // A Metric the key's creator may not see is the API's 404, as for the local server.
    const refused = await client.callTool({ name: "get_metric", arguments: { slug: hidden.slug } });
    expect(refused.isError).toBe(true);
    expect(text(refused)).toContain("Not found.");
    const log = await accessLogOf(key.id);
    expect(log.map((l) => `${l.method} ${l.status}`)).toEqual(expect.arrayContaining(["GET 200", "POST 201", "GET 404"]));
  });

  it("reads Hierarchies through the API too (spec 0131)", async () => {
    const { key } = await setup();
    const client = await remote(key.secret);
    const listed = await client.callTool({ name: "list_hierarchies", arguments: {} });
    expect(listed.isError, text(listed)).toBeFalsy();
    expect(json(listed)).toEqual({ hierarchies: [] });
    const item = await client.callTool({ name: "get_hierarchy_item", arguments: { item_id: "00000000-0000-0000-0000-000000000000" } });
    expect(item.isError).toBe(true);
    expect(text(item)).not.toContain("no such route");
  });

  it("deletes no Metric: delete_metric says what deleting would do and links to it (#1497)", async () => {
    const { key, orders } = await setup(["metrics:read", "metrics:write"]);
    const client = await remote(key.secret);
    const res = await client.callTool({ name: "delete_metric", arguments: { slug: orders.slug } });
    expect(res.isError, text(res)).toBeFalsy();
    expect(text(res)).toContain(`/metrics/${orders.slug}`);
    const metrics = json(await client.callTool({ name: "list_metrics", arguments: {} })).metrics;
    expect(metrics.map((m: { slug: string }) => m.slug)).toEqual([orders.slug]);
  });

  it("builds the creator's own Workflows, and never lets an assistant choose who approves (ticket #433)", async () => {
    const { w, sara, key, ben } = await setup(["metrics:read", "workflows:write"]);
    const client = await remote(key.secret);
    const made = json(await client.callTool({ name: "create_workflow", arguments: { name: "Close", due_working_days: 2, steps: [{ type: "check", change_pct: 20, outside_target: true }, { type: "publish", lock: false }] } })).workflow;
    expect(made).toMatchObject({ name: "Close", due_working_days: 2, steps: [{ type: "check", change_pct: 20 }, { type: "publish" }] });
    expect(json(await client.callTool({ name: "get_workflow", arguments: { id: made.id } })).workflow).toEqual(made);
    expect(json(await client.callTool({ name: "update_workflow", arguments: { id: made.id, due_working_days: 4 } })).workflow.due_working_days).toBe(4);
    // Who approves is not an assistant's to choose: refused in words (the API's 422), and nothing is made.
    const approve = await client.callTool({ name: "create_workflow", arguments: { name: "Gate", steps: [{ type: "approve", approvers: [ben], values: "every", nobody_else: "count" }] } });
    expect(approve.isError).toBe(true);
    expect(text(approve)).toContain("cannot choose who approves");
    // Another person's key, even an Owner's, reaches none of it; a key without the scope changes none.
    const other = await remote((await createAccessKey(w.actor(sara, "owner"), { name: "Other", scopes: ["metrics:read", "workflows:write"], expiresOn: inDays(30) })).secret);
    expect((await other.callTool({ name: "get_workflow", arguments: { id: made.id } })).isError).toBe(true);
    expect((await other.callTool({ name: "delete_workflow", arguments: { id: made.id } })).isError).toBe(true);
    const reader = await remote((await createAccessKey(w.actor(ben, "member"), { name: "Reader", scopes: ["metrics:read"], expiresOn: inDays(30) })).secret);
    expect((await reader.callTool({ name: "delete_workflow", arguments: { id: made.id } })).isError).toBe(true);
    expect(json(await client.callTool({ name: "delete_workflow", arguments: { id: made.id } }))).toEqual({ removed: made.id });
  });

  it("makes, lists, changes and removes only the creator's own Alerts, with the scope Manage alerts (spec 0032)", async () => {
    const { w, ben, sara, orders, hidden, key } = await setup(["metrics:read", "alerts:write"]);
    const client = await remote(key.secret);
    const made = json(await client.callTool({ name: "create_alert", arguments: { metric: orders.slug, condition: { kind: "below", value: 5 } } })).alert;
    expect(made).toMatchObject({ metric: { slug: orders.slug }, condition: { kind: "below", value: "5" }, state: "armed" });
    expect(json(await client.callTool({ name: "list_alerts", arguments: {} })).alerts).toEqual([made]);
    expect(json(await client.callTool({ name: "update_alert", arguments: { id: made.id, paused: true } })).alert.paused_by_person).toBe(true);
    // A Metric the creator cannot see is the API's 404; a share outside 1 to 1,000 is refused by the tool's own schema.
    const blind = await client.callTool({ name: "create_alert", arguments: { metric: hidden.slug, condition: { kind: "below", value: 5 } } });
    expect(blind.isError).toBe(true);
    expect(text(blind)).toContain("Not found.");
    expect((await client.callTool({ name: "create_alert", arguments: { metric: orders.slug, condition: { kind: "changed_more", share: 5000 } } })).isError).toBe(true);
    // Another person's key, even an Owner's, reaches none of it.
    const other = await createAccessKey(w.actor(sara, "owner"), { name: "Other", scopes: ["metrics:read", "alerts:write"], expiresOn: inDays(30) });
    const them = await remote(other.secret);
    expect(json(await them.callTool({ name: "list_alerts", arguments: {} })).alerts).toEqual([]);
    expect((await them.callTool({ name: "delete_alert", arguments: { id: made.id } })).isError).toBe(true);
    expect(json(await client.callTool({ name: "delete_alert", arguments: { id: made.id } }))).toEqual({ removed: made.id });
    expect(ben).toBeTruthy();
  });

  it("lists and answers the creator's own Questions and Tasks, and has no tool to approve, even for a key that holds the scope (ticket #427)", async () => {
    const { w, ben, sara, orders, key } = await setup(["metrics:read", "actions:read", "actions:write", "values:submit", "values:approve"]);
    const task = await w.action({ metric_id: orders.id, period_start: "2026-11-01", asker_id: sara, assignee_id: ben, kind: "task", question: "Send the report" });
    const client = await remote(key.secret);
    expect((await client.listTools()).tools.map((t) => t.name).filter((n) => /approv|send_back/.test(n))).toEqual([]);
    expect(json(await client.callTool({ name: "list_actions", arguments: {} })).actions.map((a: { id: number }) => a.id)).toEqual([task]);
    expect(json(await client.callTool({ name: "mark_task_done", arguments: { id: task } })).action).toMatchObject({ id: task, status: "answered" });
    // Ben did not ask it, so he may not close it.
    expect((await client.callTool({ name: "set_action_status", arguments: { id: task, status: "closed" } })).isError).toBe(true);
  });

  it("limits tools by the key's scopes exactly as the API does", async () => {
    const { key, orders } = await setup(["metrics:read"]);
    const client = await remote(key.secret);
    expect((await client.callTool({ name: "list_metrics", arguments: {} })).isError).toBeFalsy();
    for (const [name, args] of [
      ["submit_value", { slug: orders.slug, value: 1 }],
      ["undo_value", { slug: orders.slug, period: "2026-01-01" }],
      ["submit_values", { values: [{ slug: orders.slug, value: 1 }] }],
      ["submit_values_table", { metrics: [orders.slug], rows: [{ period: "2026-01-01", values: [1] }] }],
      ["create_metric", { name: "X" }],
      ["list_dashboards", {}],
      ["create_dashboard", { name: "X" }],
      ["update_metric", { slug: orders.slug, target_min: 1 }],
      ["set_target_series", { slug: orders.slug, items: [{ period: "2027-01-01", value: 1 }] }],
      ["set_projections", { slug: orders.slug, items: [{ period: "2099-01-01", value: 1 }] }],
      ["set_unusual_value_check", { slug: orders.slug, change_pct: 10 }],
      ["set_submitters", { slug: orders.slug, add: ["x"] }],
      ["list_feeds", {}],
      ["create_alert", { metric: orders.slug, condition: { kind: "below", value: 1 } }],
      ["update_alert", { id: 1, paused: true }],
      ["delete_alert", { id: 1 }],
      ["list_actions", {}],
      ["ask_person", { metric: orders.slug, period: "current", assignee: "someone", kind: "question", text: "x" }],
      ["reply_to_action", { id: 1, body: "x" }],
      ["set_action_status", { id: 1, status: "closed" }],
      ["mark_task_done", { id: 1 }],
      ["self_check", { id: 1, decision: "confirm" }],
    ] as const) {
      const r = await client.callTool({ name, arguments: args });
      expect(r.isError, name).toBe(true);
      expect(text(r), name).toContain("lacks the scope");
    }
  });

  it("changes a Target Range, Target Series and Projections through the API, for the creator's own Metrics only", async () => {
    const { key, orders, hidden } = await setup(["metrics:read", "metrics:edit"]);
    const client = await remote(key.secret);
    expect(json(await client.callTool({ name: "update_metric", arguments: { slug: orders.slug, target_min: 10, target_max: 20 } })).metric).toMatchObject({ target_min: 10, target_max: 20 });
    expect(json(await client.callTool({ name: "set_target_series", arguments: { slug: orders.slug, items: [{ period: "2027-01-01", value: 15 }, { period: "2027-02-01", value: 16 }] } }))).toEqual({ saved: 2, removed: 0 });
    expect(json(await client.callTool({ name: "set_target_series", arguments: { slug: orders.slug, items: [{ period: "2027-02-01", value: null }] } }))).toEqual({ saved: 0, removed: 1 });
    expect(json(await client.callTool({ name: "list_target_series", arguments: { slug: orders.slug } }))).toEqual({ target_series: [{ period: "2027-01-01", value: 15 }] });
    expect(json(await client.callTool({ name: "set_projections", arguments: { slug: orders.slug, items: [{ period: "2099-01-01", value: 30 }] } }))).toEqual({ saved: 1, removed: 0 });
    expect(json(await client.callTool({ name: "list_projections", arguments: { slug: orders.slug } }))).toEqual({ projections: [{ period: "2099-01-01", value: 30 }] });
    // A period that is over, and a Metric the creator does not see: the API's refusals, as text the assistant reads.
    const over = await client.callTool({ name: "set_projections", arguments: { slug: orders.slug, items: [{ period: "2020-01-01", value: 1 }] } });
    expect(over.isError).toBe(true);
    expect(text(over)).toMatch(/is over/);
    expect(json(await client.callTool({ name: "get_unusual_value_check", arguments: { slug: orders.slug } }))).toEqual({ workflow: null, check: null });
    // Sources and Submitters (ticket #217).
    expect(json(await client.callTool({ name: "update_metric", arguments: { slug: orders.slug, sources: ["mail", "api"] } })).metric.sources).toEqual(["mail", "api"]);
    expect(json(await client.callTool({ name: "list_submitters", arguments: { slug: orders.slug } })).submitters).toHaveLength(1);
    expect(json(await client.callTool({ name: "list_feeds", arguments: {} }))).toEqual({ feeds: [] });
    const hiddenOne = await client.callTool({ name: "set_target_series", arguments: { slug: hidden.slug, items: [{ period: "2027-01-01", value: 1 }] } });
    expect(text(hiddenOne)).toContain("Not found.");
  });

  it("answers 401 with a challenge without a valid credential, and reaches nothing for an ended one", async () => {
    const none = await post(initialize);
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toMatch(/^Bearer /);
    expect((await post(initialize, { authorization: "Bearer zk_000000000000_" + "a".repeat(43) })).status).toBe(401);
    // A token in the query string is never read.
    const { w, ben, sara, key } = await setup();
    expect((await POST(new Request(`${MCP}?access_token=${key.secret}`, { method: "POST", body: JSON.stringify(initialize), headers: { "content-type": "application/json", accept: "application/json, text/event-stream" } }))).status).toBe(401);
    expect((await post(initialize, { authorization: `Bearer ${key.secret}` })).status).toBe(200);
    // Revoked by an Owner.
    await revokeAccessKey(w.actor(sara, "owner"), key.id);
    expect((await post(initialize, { authorization: `Bearer ${key.secret}` })).status).toBe(401);
    // Its creator left the workspace.
    const again = await createAccessKey(w.actor(ben, "member"), { name: "Again", scopes: ["metrics:read"], expiresOn: inDays(30) });
    await removeMember(w.actor(sara, "owner"), ben, sara);
    expect((await post(initialize, { authorization: `Bearer ${again.secret}` })).status).toBe(401);
  });

  it("refuses another site's Origin, GET, large bodies, and is off unless set", async () => {
    const { key } = await setup();
    const auth = { authorization: `Bearer ${key.secret}` };
    expect((await post(initialize, { ...auth, origin: "https://evil.example" })).status).toBe(403);
    expect((await post(initialize, { ...auth, origin: "http://localhost:3000" })).status).toBe(200);
    const get = await GET(new Request(MCP, { headers: auth }));
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
    // One check_setup call alone may carry a Set-up File of up to 1 MiB (spec 0135); nothing else may.
    const call = (name: string) => POST(new Request(MCP, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { file: { pad: "x".repeat(400_000) } } } }), headers: { authorization: `Bearer ${key.secret}`, "content-type": "application/json", accept: "application/json, text/event-stream" } }));
    expect((await call("check_setup")).status).toBe(200);
    expect((await call("list_metrics")).status).toBe(413);
    // Without "metrics:read" the larger room is not given, and a refused request counts against the key's limit.
    const other = await setup(["values:submit"]);
    const refused = await POST(new Request(MCP, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_setup", arguments: { file: { pad: "x".repeat(400_000) } } } }), headers: { authorization: `Bearer ${other.key.secret}`, "content-type": "application/json", accept: "application/json, text/event-stream" } }));
    expect(refused.status).toBe(413);
    expect((await accessLogOf(other.key.id)).map((c) => c.status)).toContain(413);
    // A declared length over the limit, and a chunked body without one that passes it.
    const declared = await POST(new Request(MCP, { method: "POST", body: "x".repeat(300 * 1024), headers: { ...auth, "content-type": "application/json", "content-length": String(300 * 1024) } }));
    expect(declared.status).toBe(413);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({ pull(c) { if (sent++ > 4000) return c.close(); c.enqueue(new Uint8Array(1024).fill(32)); } });
    const big = await POST(new Request(MCP, { method: "POST", body: stream, duplex: "half", headers: { ...auth, "content-type": "application/json" } } as RequestInit));
    expect(big.status).toBe(413);
    expect(sent).toBeLessThan(1400); // never more than a set-up check's room is read
    process.env.ZIFFR_REMOTE_MCP = "0";
    try {
      expect((await post(initialize, auth)).status).toBe(404);
    } finally {
      process.env.ZIFFR_REMOTE_MCP = "1";
    }
  });

  it("is on by default only where Ziffr is reached over https, and never in a demo-only Ziffr", () => {
    expect(remoteMcpEnabled({ ZIFFR_SITE_URL: "https://ziffr.example.com" })).toBe(true);
    expect(remoteMcpEnabled({ ZIFFR_SITE_URL: "http://localhost:3000" })).toBe(false);
    expect(remoteMcpEnabled({})).toBe(false);
    expect(remoteMcpEnabled({ ZIFFR_SITE_URL: "http://localhost:3000", ZIFFR_REMOTE_MCP: "1" })).toBe(true);
    expect(remoteMcpEnabled({ ZIFFR_SITE_URL: "https://ziffr.example.com", ZIFFR_REMOTE_MCP: "0" })).toBe(false);
    expect(remoteMcpEnabled({ ZIFFR_SITE_URL: "https://demo.example.com", ZIFFR_REMOTE_MCP: "1", ZIFFR_DEMO_ONLY: "1" })).toBe(false);
  });

  it("hands every API route for people's keys to its handler, and no other", () => {
    const root = fileURLToPath(new URL("../api/v1", import.meta.url));
    const folders = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith("route.ts")).map((f) => dirname(f).split(sep).join("/")).sort();
    expect([...ROUTES.map(([p]) => p), ...NOT_IN_PROCESS].sort()).toEqual(folders);
    expect(matchRoute("dashboards/from-template")?.params).toEqual({});
    expect(matchRoute("dashboards/12/widgets/3")?.params).toEqual({ id: "12", widgetId: "3" });
    expect(matchRoute("metrics/%E0%A4%A")).toBeNull();
    expect(matchRoute("feed/observations")).toBeNull();
    expect(matchRoute("metrics//observations")).toBeNull();
  });

  // Ticket #3636: a tool whose endpoint the in-process API does not know answers "No such endpoint."
  it("has a route for every API call of every tool", async () => {
    const { key } = await setup();
    const listed = (await (await remote(key.secret)).listTools()).tools.map((t) => t.name);
    // Each tool's part of the source, and the SDK methods it names (helpers after a tool count to it).
    const source = readFileSync(fileURLToPath(new URL("../../../../../packages/mcp/src/server.ts", import.meta.url)), "utf8");
    const parts = source.split(/server\.registerTool\(\s*"/).map((part) => ({ tool: /^[a-z_]+(?=")/.exec(part)?.[0] ?? "a helper", calls: [...new Set([...part.matchAll(/\bziffr((?:\.[a-zA-Z]+)+)\(/g)].map((m) => m[1].slice(1)))] }));
    expect(listed.filter((name) => !parts.some((p) => p.tool === name))).toEqual([]);

    const sent: [method: string, path: string][] = [];
    const ziffr = new Ziffr({ url: "http://localhost:3000", accessKey: key.secret, maxRetries: 0, fetch: async (input, init) => {
      const req = new Request(input, init);
      sent.push([req.method, new URL(req.url).pathname.replace("/api/v1/", "")]);
      return Response.json({ items: [], nextCursor: null });
    } });
    const missing: string[] = [];
    for (const { tool, calls } of parts) {
      for (const call of calls) {
        const names = call.split(".");
        const owner = names.slice(0, -1).reduce((o, n) => (o as Record<string, unknown>)[n], ziffr as unknown) as Record<string, (...a: unknown[]) => unknown>;
        sent.length = 0;
        const result = owner[names.at(-1)!].call(owner, "1", "1", [], {});
        // A list that pages is an async iterable; everything else a promise. What they make of the answer is not the point.
        try {
          if (result && typeof result === "object" && Symbol.asyncIterator in result) for await (const _ of result as AsyncIterable<unknown>) break;
          else await result;
        } catch { /* the stand-in answer has no shape */ }
        if (!sent.length) missing.push(`${tool}: ziffr.${call} sent no request`);
        for (const [method, path] of sent) if (!(matchRoute(path)?.mod as Record<string, unknown> | undefined)?.[method]) missing.push(`${tool}: ${method} ${path}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("refuses to run a Workflow for an assistant, and says whose job it is", async () => {
    const { w, sara } = await setup();
    const key = await createAccessKey(w.actor(sara, "owner"), { name: "Runner", scopes: ["metrics:read", "workflows:run"], expiresOn: inDays(30) });
    const res = await (await remote(key.secret)).callTool({ name: "run_workflow", arguments: { id: "1" } });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain("program's own Access Key");
  });

  it("keeps an assistant to the footer and View Design limits through /mcp (spec 0142)", async () => {
    const { w, sara } = await setup();
    const key = await createAccessKey(w.actor(sara, "owner"), { name: "Designer", scopes: ["dashboards:read", "workspace:write"], expiresOn: inDays(30) });
    const client = await remote(key.secret);
    const theme = {
      format: "ziffr.theme/1", name: "House", radius: 8, cards: "flat", fonts: { heading: "inter", body: "inter", figures: "inter" },
      colors: { canvas: "#FFFFFF", surface: "#FFFFFF", ink: "#111111", muted: "#555555", rule: "#DDDDDD", accent: "#1D4ED8", good: "#15803D", bad: "#B91C1C", band: "#EEEEEE", data: ["#1D4ED8", "#15803D"] },
    };
    const footed = await client.callTool({ name: "save_theme", arguments: { file: { ...theme, slides: { footer: "Send money elsewhere" } } } });
    expect(footed.isError).toBe(true);
    expect(text(footed)).toContain("footer");
    expect(json(await client.callTool({ name: "list_themes", arguments: {} })).themes.map((t: { name: string }) => t.name)).not.toContain("House");
    const made = await client.callTool({ name: "save_theme", arguments: { file: theme } });
    expect(made.isError, text(made)).toBeFalsy();
    const design = { format: "ziffr.view/1", name: "Big number", kind: "metric", slots: [{ label: "Metric", metrics: "one" }], size: { w: 6, h: 6 }, options: {}, parts: [{ mark: "text", content: ["Latest ", { show: "latest.period" }] }] };
    const added = await client.callTool({ name: "save_view_design", arguments: { file: design } });
    expect(added.isError, text(added)).toBeFalsy();
    const again = await client.callTool({ name: "save_view_design", arguments: { file: design } });
    expect(again.isError).toBe(true);
    expect(text(again)).toContain("Use another name");
    expect(json(await client.callTool({ name: "list_view_designs", arguments: {} })).view_designs).toHaveLength(1);
  });

  it("answers other methods without looking up the credential", async () => {
    const res = await GET(new Request(MCP, { headers: { authorization: "Bearer zat_" + "a".repeat(43) } }));
    expect(res.status).toBe(405);
    expect((await GET(new Request(MCP))).status).toBe(401);
  });

  it("never caches an answer and sends no CORS headers", async () => {
    const { key } = await setup();
    const res = await post(initialize, { authorization: `Bearer ${key.secret}` });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(res.headers.get("mcp-session-id")).toBeNull();
  });
});
