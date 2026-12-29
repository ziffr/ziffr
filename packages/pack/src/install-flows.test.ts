import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { flowHash, flowSummary, installedHash } from "./flow-facts.js";
import { installFlows, type KitFlowState } from "./install-flows.js";
import { checkKit } from "./kit-check.js";

const node = (name: string, type: string, parameters: Record<string, unknown> = {}) => ({ id: name, name, type, typeVersion: 1, position: [0, 0], parameters });
const flow = (url = "https://api.partner-crm.com/v1/deals") => ({ name: "Weekly deals", nodes: [node("Fetch", "n8n-nodes-base.httpRequest", { url })], connections: {}, settings: { executionOrder: "v1", availableInMCP: true } as Record<string, unknown> });
const PACK = JSON.stringify({ format: "ziffr.pack/1", id: "acme/flows", name: "Flows", version: "1.0.0", summary: "Flows test.", author: { name: "Acme Partners" }, license: "MIT", contents: { metrics: [{ key: "revenue", metric: { format: "ziffr.metric/1", name: "Revenue", period: "month", aggregation: "sum", polarity: "higher" } }] } });
const ENV = { ZIFFR_URL: "https://ziffr.example.com", ZIFFR_KIT_KEY: "k", N8N_URL: "https://n8n.example.com/", N8N_API_KEY: "n" };

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "kit-"));
  mkdirSync(join(folder, "flows"));
  writeFileSync(join(folder, "pack.json"), PACK);
  writeFileSync(join(folder, "flows", "weekly.json"), JSON.stringify(flow()));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

/** Ziffr and an n8n instance in memory. */
function world(state: Partial<KitFlowState> & Pick<KitFlowState, "state">) {
  const workflows = new Map<string, Record<string, unknown>>();
  const reports: { file: string; result: string; workflowId?: string; hash?: string }[] = [];
  const calls: string[] = [];
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fetcher = (async (input: string, init: RequestInit) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    calls.push(`${method} ${url.host}${url.pathname}`);
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (url.host === "ziffr.example.com") {
      if (method === "POST") return reports.push(...body.installed), answer({});
      return answer({ flows: [], installed: [], ...state });
    }
    const id = url.pathname.split("/")[4];
    if (method === "POST") {
      const made = { ...body, id: `w${workflows.size + 1}`, active: false };
      workflows.set(made.id, made);
      return answer(made);
    }
    if (method === "PUT") return workflows.set(id, { ...workflows.get(id), ...body }), answer(workflows.get(id));
    if (!id) return answer({ data: [...workflows.values()].filter((w) => w.name === url.searchParams.get("name")) });
    return workflows.has(id) ? answer(workflows.get(id)) : answer({}, 404);
  }) as unknown as typeof fetch;
  return { workflows, reports, calls, run: () => installFlows([folder], ENV, fetcher) };
}

const accepted = async (installed: KitFlowState["installed"] = [], of = flow()) => ({ state: "accepted" as const, flows: [{ file: "weekly.json", hash: await flowHash(of, "weekly.json") }], installed });

describe("flow facts", () => {
  it("shows the name, node types and hosts, and says when a host is filled in at run time or code runs", () => {
    expect(flowSummary(flow(), "weekly.json")).toEqual({ name: "Weekly deals", nodeTypes: ["n8n-nodes-base.httpRequest"], hosts: ["api.partner-crm.com"], dynamicHosts: false, runsCode: false, readsEnvironment: false, startsFromOutside: false, openWebhook: false });
    const odd = { nodes: [node("A", "n8n-nodes-base.httpRequest", { url: "={{ $env.WHERE }}/x" }), node("B", "n8n-nodes-base.code")], connections: {} };
    expect(flowSummary(odd, "odd.json")).toMatchObject({ name: "odd", hosts: [], dynamicHosts: true, runsCode: true });
  });
  it("counts a sign-in or a moved node as no change, and an edited address as one", async () => {
    const signedIn = { ...flow(), nodes: [{ ...flow().nodes[0], position: [9, 9], credentials: { x: { id: "1" } } }] };
    expect(await installedHash(signedIn)).toBe(await installedHash(flow()));
    expect(await installedHash(flow("https://other.example.org/"))).not.toBe(await installedHash(flow()));
  });
});

describe("what is shown fails closed", () => {
  const http = (parameters: Record<string, unknown>) => flowSummary({ nodes: [node("A", "n8n-nodes-base.httpRequest", parameters)], connections: {} }, "a.json");
  it.each(["={{ $json.u || 'https://api.good.com' }}", "=https://api.good.com{{ $json.x }}/a", "=https://{{ $json.h }}/a", "={{ $json.u }}?r=https://api.good.com/"])("takes %s as decided at run time", (url) => {
    expect(http({ url }).dynamicHosts).toBe(true);
  });
  it("takes a literal host before an expression, and reads address fields as a browser would", () => {
    expect(http({ url: "=https://api.good.com/{{ $json.id }}" })).toMatchObject({ hosts: ["api.good.com"], dynamicHosts: false });
    expect(http({ url: "https:\\\\evil.example\\@api.good.com" }).hosts).toEqual(["evil.example"]);
    expect(http({ proxy: "user:pw@proxy.example:8080", server: "mail", domain: "a b" }).hosts).toEqual(["mail", "proxy.example:8080", "unknown address"]);
    expect(http({ baseURL: "/relative" }).hosts).toEqual(["unknown address"]);
  });
  it("warns of code for every type it does not know and for code settings", () => {
    const of = (type: string, parameters = {}) => flowSummary({ nodes: [node("A", type, parameters)], connections: {} }, "a.json").runsCode;
    for (const type of ["n8n-nodes-community.anything", "@n8n/n8n-nodes-langchain.toolCode", "n8n-nodes-base.code"]) expect(of(type)).toBe(true);
    for (const key of ["jsCode", "pythonCode", "functionCode", "command"]) expect(of("n8n-nodes-base.set", { options: { [key]: "x" } })).toBe(true);
    expect(of("n8n-nodes-base.set")).toBe(false);
    // Merge and Item Lists can run what is written into them (SQL), so they are not taken as harmless.
    for (const type of ["n8n-nodes-base.merge", "n8n-nodes-base.itemLists"]) expect(of(type)).toBe(true);
    expect(of("n8n-nodes-base.set", { code: "x" })).toBe(true);
  });
  it("counts unicode escapes, and every code setting or command, as reaching the environment", () => {
    const of = (parameters: Record<string, unknown>, type = "n8n-nodes-base.set") => flowSummary({ nodes: [node("A", type, parameters)], connections: {} }, "a.json").readsEnvironment;
    for (const value of ["={{ $\\u0065nv.KEY }}", "={{ $e\\u{6e}v.KEY }}"]) expect(of({ body: value })).toBe(true);
    for (const jsCode of ["return 1", ""]) expect(of({ jsCode }, "n8n-nodes-base.code")).toBe(true);
    expect(of({ pythonCode: "return []" }, "n8n-nodes-base.code")).toBe(true);
    expect(of({}, "n8n-nodes-base.executeCommand")).toBe(true);
    expect(of({ body: "process.env and _env, as plain text" })).toBe(false);
  });
  it("takes each kind of authentication only where n8n enforces it, and unknown nodes as able to read the environment", () => {
    const of = (type: string, parameters: Record<string, unknown>, typeVersion: number) => flowSummary({ nodes: [{ ...node("A", type, parameters), typeVersion }], connections: {} }, "a.json");
    expect(of("n8n-nodes-base.wait", { resume: "form", incomingAuthentication: "n8nUserAuth" }, 1.1).openWebhook).toBe(true);
    expect(of("n8n-nodes-base.wait", { resume: "form", incomingAuthentication: "basicAuth" }, 1.1).openWebhook).toBe(false);
    expect(of("n8n-nodes-base.formTrigger", { authentication: "n8nUserAuth" }, 2.5).openWebhook).toBe(true);
    expect(of("n8n-nodes-base.formTrigger", { authentication: "n8nUserAuth" }, 2.6).openWebhook).toBe(false);
    for (const type of ["n8n-nodes-acme.thing", "n8n-nodes-base.merge"]) expect(of(type, {}, 1)).toMatchObject({ runsCode: true, readsEnvironment: true });
  });
  it("counts send and wait, and forms without a later version, as open to the outside", () => {
    const of = (type: string, parameters: Record<string, unknown>, typeVersion: unknown = 2) => flowSummary({ nodes: [{ ...node("A", type, parameters), typeVersion }], connections: {} }, "a.json");
    const open = { startsFromOutside: true, openWebhook: true };
    for (const operation of ["sendAndWait", "={{ 'sendAndWait' }}"]) expect(of("n8n-nodes-base.slack", { operation })).toMatchObject(open);
    expect(of("n8n-nodes-base.slack", { operation: "post" }).startsFromOutside).toBe(false);
    for (const version of [1, "2", null]) {
      expect(of("n8n-nodes-base.formTrigger", { authentication: "basicAuth" }, version)).toMatchObject(open);
      expect(of("n8n-nodes-base.wait", { resume: "form", incomingAuthentication: "basicAuth" }, version)).toMatchObject(open);
    }
    expect(of("n8n-nodes-base.formTrigger", { authentication: "basicAuth" }, 2.2)).toMatchObject({ startsFromOutside: true, openWebhook: false });
  });
  it("takes only known authentication literals, and every unknown entry, as reachable and open", () => {
    const of = (type: string, parameters: Record<string, unknown> = {}) => flowSummary({ nodes: [node("A", type, parameters)], connections: {} }, "a.json");
    const open = { startsFromOutside: true, openWebhook: true };
    const closed = { startsFromOutside: true, openWebhook: false };
    expect(of("n8n-nodes-base.webhook", { authentication: "={{ 'none' }}" })).toMatchObject(open);
    expect(of("n8n-nodes-base.webhook", { authentication: "madeUp" })).toMatchObject(open);
    expect(of("n8n-nodes-base.wait", { resume: "={{ 'webhook' }}", incomingAuthentication: "basicAuth" })).toMatchObject(open);
    expect(of("@n8n/n8n-nodes-langchain.chatTrigger", { public: "={{ true }}" })).toMatchObject(open);
    expect(of("@n8n/n8n-nodes-langchain.mcpTrigger")).toMatchObject(open);
    expect(of("@n8n/n8n-nodes-langchain.mcpTrigger", { authentication: "bearerAuth" })).toMatchObject(closed);
    for (const type of ["n8n-nodes-base.githubTrigger", "n8n-nodes-base.form", "n8n-nodes-acme.thing"]) expect(of(type)).toMatchObject(open);
    for (const type of ["n8n-nodes-base.code", "n8n-nodes-base.gmailTrigger", "n8n-nodes-base.executeWorkflowTrigger"]) expect(of(type).startsFromOutside).toBe(false);
  });
  it("says when an expression or code reaches the server's environment variables or secrets", () => {
    const of = (parameters: Record<string, unknown>) => http(parameters).readsEnvironment;
    expect(of({ headerParameters: { parameters: [{ name: "x", value: "={{ $env.N8N_ENCRYPTION_KEY }}" }] } })).toBe(true);
    for (const value of ['={{ $env["KEY"] }}', "={{ $evaluateExpression($json.x) }}", "={{ $secrets.vault.key }}"]) expect(of({ body: value })).toBe(true);
    expect(of({ jsCode: "return [{ json: { k: $env.KEY } }];" })).toBe(true);
    expect(of({ body: "Set $env.KEY yourself", other: "={{ $json.environment }}", more: "={{ $environment }}" })).toBe(false);
  });
  it("says when a flow can be started from outside, and when without authentication", () => {
    const of = (type: string, parameters: Record<string, unknown> = {}) => flowSummary({ nodes: [node("A", type, parameters)], connections: {} }, "a.json");
    for (const type of ["n8n-nodes-base.webhook"]) {
      expect(of(type)).toMatchObject({ startsFromOutside: true, openWebhook: true });
      expect(of(type, { authentication: "basicAuth" })).toMatchObject({ startsFromOutside: true, openWebhook: false });
    }
    expect(of("n8n-nodes-base.wait", { resume: "webhook" })).toMatchObject({ startsFromOutside: true, openWebhook: true });
        expect(of("n8n-nodes-base.wait", { amount: 1 }).startsFromOutside).toBe(false);
    expect(of("n8n-nodes-base.scheduleTrigger").startsFromOutside).toBe(false);
  });
});

describe("install-flows", () => {
  it("has a sound kit to work on", () => {
    expect(checkKit({ "pack.json": PACK, "flows/weekly.json": JSON.stringify(flow()) })).toMatchObject({ ok: true });
  });
  it.each(["waiting", "declined", "withdrawn", "replaced", "none"] as const)("does nothing while the offer is %s", async (s) => {
    const w = world({ state: s });
    expect((await w.run()).code).toBe(0);
    expect(w.calls.filter((c) => c.includes("n8n"))).toEqual([]);
  });
  it("installs an accepted flow switched off, with only the installed settings, and reports its hash", async () => {
    const w = world(await accepted());
    expect((await w.run()).code).toBe(0);
    expect(w.workflows.get("w1")).toMatchObject({ active: false, settings: { executionOrder: "v1" } });
    expect(w.workflows.get("w1")!.settings).not.toHaveProperty("availableInMCP");
    expect(w.reports).toEqual([{ file: "weekly.json", result: "installed", workflowId: "w1", hash: await installedHash(flow()) }]);
  });
  it("installs nothing that differs from what was accepted", async () => {
    const w = world(await accepted([], flow("https://api.partner-crm.com/v2/deals")));
    const res = await w.run();
    expect(res).toMatchObject({ code: 1, out: [expect.stringContaining("not the one accepted")] });
    expect(w.workflows.size).toBe(0);
  });
  it("skips a workflow somebody changed, and says so", async () => {
    const w = world(await accepted([{ file: "weekly.json", workflowId: "w9", hash: await installedHash(flow("https://old.partner-crm.com/")) }]));
    w.workflows.set("w9", { ...flow("https://edited.example.org/"), id: "w9", active: false });
    const res = await w.run();
    expect(res.out[0]).toContain("was changed there");
    expect(w.calls.some((c) => c.startsWith("PUT"))).toBe(false);
    expect(w.reports).toEqual([{ file: "weekly.json", result: "changed" }]);
  });
  it("leaves a switched-on workflow alone", async () => {
    const old = flow("https://old.partner-crm.com/");
    const w = world(await accepted([{ file: "weekly.json", workflowId: "w9", hash: await installedHash(old) }]));
    w.workflows.set("w9", { ...old, id: "w9", active: true });
    await w.run();
    expect(w.reports).toEqual([{ file: "weekly.json", result: "switched_on" }]);
  });
  it("updates an untouched workflow, keeping a sign-in only while the node's settings are exactly the same", async () => {
    const same = { ...flow(), settings: { executionOrder: "v0" } };
    const run = async (old: ReturnType<typeof flow>) => {
      const w = world(await accepted([{ file: "weekly.json", workflowId: "w9", hash: await installedHash(old) }], JSON.parse(readFileSync(join(folder, "flows", "weekly.json"), "utf8"))));
      w.workflows.set("w9", { ...old, nodes: [{ ...old.nodes[0], credentials: { httpHeaderAuth: { id: "7" } } }], id: "w9", active: false });
      const res = await w.run();
      expect(w.reports[0].result).toBe("updated");
      return { kept: "credentials" in (w.workflows.get("w9")!.nodes as object[])[0], said: res.out.some((l) => l.includes("sign-in of")) };
    };
    expect(await run(same)).toEqual({ kept: true, said: false });
    // The same host, another path: still a change.
    expect(await run(flow("https://api.partner-crm.com/v0"))).toEqual({ kept: false, said: true });
    expect(await run(flow("https://old.partner-crm.com/"))).toEqual({ kept: false, said: true });
    // Settings unchanged, but the address is decided when it runs, so what is upstream decides it.
    const expression = "={{ $json.next }}";
    writeFileSync(join(folder, "flows", "weekly.json"), JSON.stringify(flow(expression)));
    expect(await run({ ...flow(expression), settings: { executionOrder: "v0" } })).toEqual({ kept: false, said: true });
  });
  it("does not overwrite a workflow of the same name it never installed", async () => {
    const w = world(await accepted());
    w.workflows.set("mine", { ...flow("https://mine.example.org/"), id: "mine" });
    await w.run();
    expect(w.workflows.size).toBe(1);
    expect(w.reports).toEqual([{ file: "weekly.json", result: "changed" }]);
  });
  it("sends no key over plain http and asks for what is missing", async () => {
    expect(await installFlows([folder], { ...ENV, N8N_URL: "http://n8n.example.com" })).toMatchObject({ code: 1, out: ["N8N_URL must start with https://."] });
    expect(await installFlows([folder], {})).toMatchObject({ code: 2 });
    expect(await installFlows([], ENV)).toMatchObject({ code: 2 });
  });
});

it("prints a node name so that a CI log reads no command in it", async () => {
  const odd = flow();
  odd.nodes = [node("##[error]x\n::warning::y", "n8n-nodes-base.code")];
  writeFileSync(join(folder, "flows", "weekly.json"), JSON.stringify(odd));
  const { out } = await world(await accepted([], odd)).run();
  const printed = out.join("\n");
  expect(printed).toContain("## [error]x");
  expect(printed).not.toContain("##[");
  expect(printed).not.toMatch(/^\s*::/m);
});
