// The remote MCP Server for a connection of several Workspaces (spec 0089, ticket 2): the tool list follows the
// connection's shape, a read names a Workspace by name or id, a change always by id, every call acts as the person in
// the Workspace it names, and a Workspace the connection lacks is refused, never ignored.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createAccessKey } from "@ziffr/core/access-keys";
import { approveConnection, mcpResource, registerClient, tokenRequest } from "@ziffr/core/assistant-connections";
import { accessLogOf, changeRows, insertRow, workspace } from "@ziffr/core/test/db-fixtures";
import { POST } from "./route";

const MCP = "http://localhost:3000/mcp";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const before = process.env.ZIFFR_REMOTE_MCP;
beforeAll(() => { process.env.ZIFFR_REMOTE_MCP = "1"; });
afterAll(() => { process.env.ZIFFR_REMOTE_MCP = before; });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const text = (r: unknown) => (r as { content: { text: string }[] }).content[0].text;
const json = (r: unknown) => JSON.parse(text(r));
const isError = (r: unknown) => (r as { isError?: boolean }).isError === true;

async function remote(secret: string) {
  const transport = new StreamableHTTPClientTransport(new URL(MCP), { fetch: (url, init) => POST(new Request(url, init)), requestInit: { headers: { authorization: `Bearer ${secret}` } } });
  const client = new Client({ name: "test", version: "1" });
  await client.connect(transport);
  cleanups.push(() => client.close());
  return client;
}

/** Ben is a member of two Workspaces, each with a Metric, and connects an assistant that reaches both (or only the first). */
async function connected(both = true) {
  const a = await workspace(); cleanups.push(a.cleanup);
  const b = await workspace(); cleanups.push(b.cleanup);
  await changeRows("workspaces", { id: a.id }, { name: `Alpha ${a.id.slice(0, 6)}` });
  await changeRows("workspaces", { id: b.id }, { name: `Beta ${b.id.slice(0, 6)}` });
  const ben = await a.person("member");
  await insertRow("memberships", { workspace_id: b.id, user_id: ben, role: "member" });
  const orders = await a.metric(ben, { name: "Orders" }); await a.token(orders.id, ben);
  const budget = await b.metric(ben, { name: "Budget" }); await b.token(budget.id, ben);
  const client0 = await registerClient({ client_name: "Claude", redirect_uris: [REDIRECT] }, `198.51.${randomInt(0, 255)}.${randomInt(1, 254)}`);
  const verifier = randomBytes(48).toString("base64url");
  const params = { response_type: "code", client_id: client0.id, redirect_uri: REDIRECT, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", state: "s", scope: "metrics:read values:submit offline_access", resource: mcpResource() };
  const scopes = ["metrics:read", "values:submit"];
  const made = await approveConnection(a.actor(ben, "member"), params, { workspaces: both ? [{ id: a.id, scopes }, { id: b.id, scopes }] : [{ id: a.id, scopes }], defaultId: a.id, endsOn: inDays(30) });
  const t = await tokenRequest({ grant_type: "authorization_code", code: new URL(made.redirect).searchParams.get("code")!, code_verifier: verifier, client_id: client0.id, redirect_uri: REDIRECT, resource: mcpResource() });
  return { a, b, ben, orders, budget, made, token: t.access_token };
}

describe("/mcp for a connection of several Workspaces", () => {
  it("shows the extra tools by the connection's shape, and a single Workspace's connection exactly an Access Key's tools", async () => {
    const m = await connected();
    const tools = (await (await remote(m.token)).listTools()).tools;
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(["list_workspaces", "set_workspace"]));
    const submit = tools.find((t) => t.name === "submit_value")!;
    expect(Object.keys((submit.inputSchema as { properties: object }).properties)).toContain("workspace");
    const one = await connected(false);
    const key = await createAccessKey(one.a.actor(one.ben, "member"), { name: "Key", scopes: ["metrics:read", "values:submit"], expiresOn: inDays(30) });
    const single = (await (await remote(one.token)).listTools()).tools;
    expect(single).toEqual((await (await remote(key.secret)).listTools()).tools);
    expect(single.map((t) => t.name)).not.toContain("list_workspaces");
  });

  it("keeps the shape when every key but one has ended", async () => {
    const m = await connected();
    await changeRows("access_keys", { id: m.made.keyIds[m.b.id] }, { revoked_at: new Date().toISOString() });
    expect((await (await remote(m.token)).listTools()).tools.map((t) => t.name)).toContain("list_workspaces");
  });

  it("lists the Workspaces, reads by name or id and the default, and names the Workspace in every answer", async () => {
    const m = await connected();
    const client = await remote(m.token);
    const listed = json(await client.callTool({ name: "list_workspaces", arguments: {} }));
    expect(listed.workspaces.map((w: { id: string }) => w.id).sort()).toEqual([m.a.id, m.b.id].sort());
    expect(listed.workspaces.find((w: { id: string }) => w.id === m.a.id).is_default).toBe(true);
    const def = json(await client.callTool({ name: "list_metrics", arguments: {} }));
    expect(def.in_workspace.id).toBe(m.a.id);
    expect(def.metrics.map((x: { slug: string }) => x.slug)).toEqual([m.orders.slug]);
    const nameOfB = listed.workspaces.find((w: { id: string }) => w.id === m.b.id).name;
    for (const given of [m.b.id, nameOfB]) {
      const r = json(await client.callTool({ name: "list_metrics", arguments: { workspace: given } }));
      expect(r.in_workspace.id).toBe(m.b.id);
      expect(r.metrics.map((x: { slug: string }) => x.slug)).toEqual([m.budget.slug]);
    }
    const set = json(await client.callTool({ name: "set_workspace", arguments: { workspace: nameOfB } }));
    expect(set).toMatchObject({ workspace: { id: m.b.id }, remembered: false });
    // Nothing was stored: the next read is the default again.
    expect(json(await client.callTool({ name: "list_metrics", arguments: {} })).in_workspace.id).toBe(m.a.id);
  });

  it("refuses a change that names no Workspace or only a name, and records it where the id says", async () => {
    const m = await connected();
    const client = await remote(m.token);
    const args = { slug: m.budget.slug, value: 7, period: "2026-02-01" };
    const unnamed = await client.callTool({ name: "submit_value", arguments: args });
    expect(isError(unnamed)).toBe(true);
    expect(text(unnamed)).toContain(m.b.id);
    expect(text(unnamed)).toContain(m.a.id);
    expect(isError(await client.callTool({ name: "submit_value", arguments: { ...args, workspace: "Some name" } }))).toBe(true);
    const done = json(await client.callTool({ name: "submit_value", arguments: { ...args, workspace: m.b.id } }));
    expect(done).toMatchObject({ status: "recorded", value: 7, in_workspace: { id: m.b.id } });
    // Not in A: its key saw no write.
    expect((await accessLogOf(m.made.keyIds[m.a.id])).filter((c) => c.method === "POST")).toHaveLength(0);
    expect((await accessLogOf(m.made.keyIds[m.b.id])).filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("refuses a Workspace the connection does not have, for a read and for a change, and never ignores it", async () => {
    const m = await connected();
    const other = await workspace(); cleanups.push(other.cleanup);
    const client = await remote(m.token);
    for (const name of ["list_metrics", "submit_value"]) {
      const r = await client.callTool({ name, arguments: { workspace: other.id, slug: m.orders.slug, value: 1, period: "2026-02-01" } });
      expect(isError(r), name).toBe(true);
      expect(text(r)).not.toContain(other.id);
    }
    expect(isError(await client.callTool({ name: "list_metrics", arguments: { workspace: "x".repeat(300) } }))).toBe(true);
  });

  it("refuses a named Workspace on a connection of one Workspace and on an Access Key", async () => {
    const one = await connected(false);
    const key = await createAccessKey(one.a.actor(one.ben, "member"), { name: "Key", scopes: ["metrics:read"], expiresOn: inDays(30) });
    for (const secret of [one.token, key.secret]) {
      const r = await (await remote(secret)).callTool({ name: "list_metrics", arguments: { workspace: one.a.id } });
      expect(isError(r)).toBe(true);
      expect(text(r)).toContain("one Workspace");
    }
  });

  it("stops calls to a Workspace whose role is lost and keeps the other", async () => {
    const m = await connected();
    const client = await remote(m.token);
    await m.b.dropMember(m.ben);
    const lost = await client.callTool({ name: "list_metrics", arguments: { workspace: m.b.id } });
    expect(isError(lost)).toBe(true);
    expect(json(await client.callTool({ name: "list_metrics", arguments: { workspace: m.a.id } })).in_workspace.id).toBe(m.a.id);
  });

  it("lets the door pass when the default's key ended, and asks which Workspace instead of signing in again", async () => {
    const m = await connected();
    await changeRows("access_keys", { id: m.made.keyIds[m.a.id] }, { revoked_at: new Date().toISOString() });
    const client = await remote(m.token);
    const unnamed = await client.callTool({ name: "list_metrics", arguments: {} });
    expect(isError(unnamed)).toBe(true);
    expect(text(unnamed)).toContain(m.b.id);
    expect(json(await client.callTool({ name: "list_metrics", arguments: { workspace: m.b.id } })).in_workspace.id).toBe(m.b.id);
    // Every key ended: now it is a sign-in.
    await changeRows("access_keys", { id: m.made.keyIds[m.b.id] }, { revoked_at: new Date().toISOString() });
    const res = await POST(new Request(MCP, { method: "POST", body: "{}", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${m.token}` } }));
    expect(res.status).toBe(401);
  });

  it("takes no Workspace from a header", async () => {
    const m = await connected();
    const res = await POST(new Request(MCP, {
      method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_metrics", arguments: {} } }),
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${m.token}`, "x-ziffr-workspace": m.b.id },
    }));
    expect(JSON.stringify(await res.json())).toContain(m.a.id);
  });

  it("refuses a Workspace whose key ended, alone and as the 11th message of a batch, and writes nothing", async () => {
    const m = await connected();
    await changeRows("access_keys", { id: m.made.keyIds[m.b.id] }, { revoked_at: new Date().toISOString() });
    // The connection still has A's key and so one working Workspace: B is not its to name any more.
    const args = { slug: m.budget.slug, value: 9, period: "2026-03-01", workspace: m.b.id };
    const call = (id: number) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "submit_value", arguments: args } });
    const post = (body: unknown) => POST(new Request(MCP, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${m.token}` } }));
    const refused = (answer: unknown) => /"isError":true/.test(JSON.stringify(answer));
    expect(refused(await (await post(call(1))).json())).toBe(true);
    const filler = Array.from({ length: 10 }, (_, i) => ({ jsonrpc: "2.0", id: 100 + i, method: "tools/list" }));
    const batch = await post([...filler, call(2)]);
    // Either the whole batch is refused (400) or the call at place 11 is answered with a refusal: never run.
    if (batch.status === 200) expect(refused(await batch.json())).toBe(true); else expect(batch.status).toBe(400);
    expect((await accessLogOf(m.made.keyIds[m.b.id])).filter((c) => c.method === "POST")).toHaveLength(0);
    expect((await accessLogOf(m.made.keyIds[m.a.id])).filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("refuses a named Workspace at place 11 of a batch on a connection of one Workspace", async () => {
    const one = await connected(false);
    const filler = Array.from({ length: 10 }, (_, i) => ({ jsonrpc: "2.0", id: 100 + i, method: "tools/list" }));
    const named = { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_metrics", arguments: { workspace: one.b.id } } };
    const res = await POST(new Request(MCP, { method: "POST", body: JSON.stringify([...filler, named]), headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${one.token}` } }));
    expect(res.status).toBe(400);
  });
});
