// The stack helper against a real n8n of the bundled version (spec 0142, ticket #3812). Skipped unless
// STACK_HELPER_TEST_N8N_URL and STACK_HELPER_TEST_N8N_KEY name a throw-away n8n: it makes and deletes things there.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { applyAutomation, exportToFile, listSaved, putBack } from "../src/automations.js";
import type { Context } from "../src/context.js";
import { createCredential, deleteCredential, useCredential } from "../src/credentials.js";
import { n8n } from "../src/n8n.js";
import { createServer } from "../src/server.js";
import { readSettings } from "../src/settings.js";

const url = process.env.STACK_HELPER_TEST_N8N_URL;
const key = process.env.STACK_HELPER_TEST_N8N_KEY;

describe.skipIf(!url || !key)("against a real n8n", () => {
  const stamp = Date.now();
  const folder = mkdtempSync(join(tmpdir(), "stack-helper-n8n-"));
  const settings = readSettings({ ZIFFR_STACK_HELPER_HOME: join(folder, "home"), ZIFFR_STACK_HELPER_FOLDER: folder, ZIFFR_STACK_LIVE_N8N_URL: url, ZIFFR_STACK_LIVE_N8N_API_KEY: key });
  const ctx: Context = { settings, byCode: true };
  const api = () => n8n(settings.targets.get("live")!);
  const name = `helper test ${stamp}`;
  const trigger = { id: "t", name: "Every day", type: "n8n-nodes-base.scheduleTrigger", typeVersion: 1.2, position: [0, 0], parameters: { rule: { interval: [{ field: "days", triggerAtHour: 9 }] } } };
  const settingsNode = { id: "s", name: "Settings", type: "n8n-nodes-base.set", typeVersion: 3.4, position: [200, 0], parameters: { assignments: { assignments: [{ id: "a", name: "ziffrUrl", value: "https://dev.example.com", type: "string" }] }, options: {} } };
  const send = (id: string, nodeName: string, to: string) => ({ id, name: nodeName, type: "n8n-nodes-base.httpRequest", typeVersion: 4.2, position: [400, 0], parameters: { method: "POST", url: to, authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth", options: {} } });
  const template = (nodes: { name: string }[]) => ({ name, nodes, connections: { "Every day": { main: [[{ node: "Settings", type: "main", index: 0 }]] }, Settings: { main: [[{ node: "Send", type: "main", index: 0 }]] } }, settings: { executionOrder: "v1" } });
  const file = (value: unknown) => {
    writeFileSync(join(folder, "figures.json"), JSON.stringify(value));
    return "figures.json";
  };
  const toZiffr = "={{ $('Settings').first().json.ziffrUrl }}/api/v1/feed/observations";
  let id = "";
  let credential = "";

  afterAll(async () => {
    if (!url) return;
    for (const w of await api().workflows()) if (w.name === name) await api().deactivate(w.id).then(() => fetch(`${url}/api/v1/workflows/${w.id}`, { method: "DELETE", headers: { "X-N8N-API-KEY": key! } }));
    for (const c of await api().credentials()) if (c.name === name) await api().deleteCredential(c.id);
  });

  it("imports a template switched off, naming the node that needs a credential", async () => {
    const made = await applyAutomation(ctx, "live", file(template([trigger, settingsNode, send("h", "Send", toZiffr)])));
    expect(made).toMatchObject({ done: true, created: true, on: false, needCredentials: [{ node: "Send", type: "httpHeaderAuth" }] });
    id = made.id as string;
    const again = await applyAutomation(ctx, "live", "figures.json");
    expect(again).toMatchObject({ done: true, created: false, id });
    expect((await api().workflows()).filter((w) => w.name === name)).toHaveLength(1);
  });

  it("creates a credential limited to a host and gives it to the node after a yes", async () => {
    const made = await createCredential(ctx, "live", name, { type: "httpHeaderAuth", data: { name: "Authorization", value: "Bearer test-secret-value" }, allowedHosts: ["dev.example.com"] });
    expect(made.done).toBe(true);
    expect(JSON.stringify(made)).not.toContain("test-secret-value");
    credential = made.id as string;
    const asked = await useCredential(ctx, "live", id, "Send", credential);
    expect(asked.needsYes?.[0]?.lines.join()).toContain("dev.example.com");
    const done = await useCredential({ ...ctx, yes: [asked.needsYes![0]!.code] }, "live", id, "Send", credential);
    expect(done.done).toBe(true);
    await api().activate(id);
  });

  it("overwrites a live automation and keeps its values, credential, schedule and on", async () => {
    const live = await api().workflow(id);
    const nodes = live.nodes.map((n) => n.name === "Settings" ? { ...n, parameters: { ...settingsNode.parameters, assignments: { assignments: [{ id: "a", name: "ziffrUrl", value: "https://live.example.com", type: "string" }] } } }
      : n.name === "Every day" ? { ...n, parameters: { rule: { interval: [{ field: "days", triggerAtHour: 6 }] } } } : n);
    await api().update(id, { name: live.name, nodes, connections: live.connections, settings: live.settings });
    const changed = { ...send("h", "Send", toZiffr), parameters: { ...send("h", "Send", toZiffr).parameters, method: "PUT" } };
    const changedFile = file(template([trigger, settingsNode, changed]));
    const first = await applyAutomation(ctx, "live", changedFile);
    expect(first.needsYes?.map((q) => q.kind)).toContain("besideKept");
    const done = await applyAutomation({ ...ctx, yes: first.needsYes!.map((q) => q.code) }, "live", changedFile);
    expect(done).toMatchObject({ done: true, on: true });
    const after = await api().workflow(id);
    expect(after.activeVersionId).toBe(after.versionId);
    const text = JSON.stringify(after.nodes);
    expect(text).toContain("https://live.example.com");
    expect(text).toContain('"triggerAtHour":6');
    expect(text).toContain(credential);
    expect(text).toContain('"PUT"');
  });

  it("asks before overwriting a change made by hand, and separately before the work beside something kept changes", async () => {
    const live = await api().workflow(id);
    await api().update(id, { name: live.name, nodes: live.nodes.map((n) => (n.name === "Send" ? { ...n, parameters: { ...n.parameters, method: "PATCH" } } : n)), connections: live.connections, settings: live.settings });
    const elsewhere = file(template([trigger, settingsNode, send("h", "Send", "https://elsewhere.example.net/x")]));
    const asked = await applyAutomation(ctx, "live", elsewhere);
    expect(asked.done).toBe(false);
    expect(asked.needsYes?.map((q) => q.kind)).toEqual(["changedByHand", "besideKept"]);
    const half = await applyAutomation({ ...ctx, yes: [asked.needsYes![0]!.code] }, "live", elsewhere);
    expect(half.needsYes?.map((q) => q.kind)).toEqual(["besideKept"]);
    expect(JSON.stringify((await api().workflow(id)).nodes)).toContain('"PATCH"');
    const done = await applyAutomation({ ...ctx, yes: asked.needsYes!.map((q) => q.code) }, "live", elsewhere);
    expect(done).toMatchObject({ done: true, on: true });
  });

  it("switches off for a new node without a credential, and puts the version before back", async () => {
    const next = template([trigger, settingsNode, send("h", "Send", "https://elsewhere.example.net/x"), send("n", "Also send", "https://other.example.org")]);
    const asked = await applyAutomation(ctx, "live", file(next));
    expect(asked.needsYes?.map((q) => q.kind)).toEqual(["besideKept"]);
    const done = await applyAutomation({ ...ctx, yes: asked.needsYes!.map((q) => q.code) }, "live", "figures.json");
    expect(done).toMatchObject({ done: true, on: false, needCredentials: [{ node: "Also send", type: "httpHeaderAuth" }] });
    expect((await api().workflow(id)).active).toBe(false);
    expect((await listSaved(ctx, "live", id)).versions.length).toBeGreaterThan(2);
    const askedBack = await putBack(ctx, "live", id);
    expect(askedBack.done).toBe(false);
    expect(askedBack.needsYes?.[0]?.lines[0]).toContain("will be switched on");
    expect((await api().workflow(id)).active).toBe(false);
    const back = await putBack({ ...ctx, yes: [askedBack.needsYes![0]!.code] }, "live", id);
    expect(back).toMatchObject({ done: true, on: true });
    expect((await api().workflow(id)).nodes).toHaveLength(3);
  });

  it("exports without credential ids", async () => {
    const out = await exportToFile(ctx, "live", id, "out.json");
    expect(out.done).toBe(true);
    const text = readFileSync(join(folder, "out.json"), "utf8");
    expect(text).not.toContain(credential);
    expect(text).not.toContain("test-secret-value");
  });

  it("deletes a credential only after a yes, asked through the MCP client itself", async () => {
    const asked = await deleteCredential(ctx, "live", credential);
    expect(asked.needsYes?.[0]?.lines.join()).toContain(name);
    const [a, b] = InMemoryTransport.createLinkedPair();
    const server = createServer(settings);
    const client = new Client({ name: "test", version: "1" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const listed = (await client.listTools()).tools.map((t) => t.name);
    expect(listed).toContain("apply_automation");
    expect(JSON.stringify((await client.listTools()).tools.map((t) => t.inputSchema))).not.toContain('"yes"');
    const result = await client.callTool({ name: "delete_credential", arguments: { target: "live", credential, yes: [asked.needsYes![0]!.code] } });
    expect(JSON.stringify(result)).toContain("ziffr-stack-helper credential delete live");
    expect(JSON.stringify(result)).not.toContain(asked.needsYes![0]!.code);
    expect((await api().credentials()).map((c) => c.id)).toContain(credential);
    await client.close();
    const done = await deleteCredential({ ...ctx, yes: [asked.needsYes![0]!.code] }, "live", credential);
    expect(done.done).toBe(true);
  });
});
