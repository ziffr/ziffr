// An exported automation as a Starter Kit's flow (spec 0142, ticket #3823): it passes the kit check, and nothing of the
// stack it was built on travels with it.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkKit } from "../../pack/src/kit-check.js";
import { differences, exportAutomation, kitFlow, plan, type Workflow } from "./automation.js";
import { applyAutomation, exportToKit } from "./automations.js";
import type { Context } from "./context.js";

const pack = JSON.stringify({
  format: "ziffr.pack/1", id: "acme/figures", name: "Figures", version: "1.0.0", summary: "Monthly figures.", author: { name: "Acme Partners" }, license: "MIT",
  contents: { metrics: [{ key: "revenue", metric: { format: "ziffr.metric/1", name: "Revenue", period: "month", aggregation: "sum", polarity: "higher" } }] },
});
const built: Workflow = {
  name: "Figures",
  connections: {},
  settings: { executionOrder: "v1", errorWorkflow: "abc" },
  nodes: [
    { id: "s", name: "Settings", type: "n8n-nodes-base.set", parameters: { assignments: { assignments: [{ name: "ziffrUrl", value: "http://localhost:3000" }, { name: "apiKey", value: "hunter2hunter2" }, { name: "days", value: 14 }] } } },
    { id: "g", name: "Sheet", type: "n8n-nodes-base.googleSheets", parameters: { documentId: { __rl: true, mode: "list", value: "1AbCdEfSheetId", cachedResultName: "Contoso payroll", cachedResultUrl: "https://docs.google.com/spreadsheets/d/1AbCdEfSheetId" } }, credentials: { googleSheetsOAuth2Api: { id: "c1", name: "Contoso Google" } } },
  ],
};

describe("a kit's flow", () => {
  it("passes the kit check and carries nothing of the builder's stack", () => {
    const exported = exportAutomation(built, "w1");
    expect(checkKit({ "pack.json": pack, "flows/figures.json": JSON.stringify(exported) }).ok).toBe(false);
    const { flow, toFill, logins } = kitFlow(exported);
    const text = JSON.stringify(flow);
    for (const gone of ["localhost", "hunter2", "Contoso", "1AbCdEfSheetId", "credentials", "errorWorkflow"]) expect(text).not.toContain(gone);
    expect(text).toContain('"value":14');
    expect(toFill.map((t) => t.field)).toEqual(["ziffrUrl", "apiKey", "documentId"]);
    expect(logins).toEqual([{ node: "Sheet", type: "googleSheetsOAuth2Api" }]);
    expect(checkKit({ "pack.json": pack, "flows/figures.json": text })).toMatchObject({ ok: true });
  });

  it("cuts off the Metric and Workspace names Ziffr put into a downloaded flow's name", () => {
    const flow: Workflow = { name: "Google Sheets to Ziffr (values) · Secret margin · Acme", connections: {}, nodes: [] };
    expect(kitFlow(flow).flow.name).toBe("Google Sheets to Ziffr (values)");
    expect(kitFlow(flow).confirm).toEqual([]);
  });

  it("asks about a name it cannot tell apart once the Connect n8n note is deleted, and carries no tags", () => {
    const flow = { name: "Weekly sales · Secret margin · Acme", tags: [{ name: "Acme" }], connections: {}, nodes: [] } as Workflow;
    const out = kitFlow(flow);
    expect(out.confirm.join()).toContain("Weekly sales · Secret margin · Acme");
    expect(out.flow).not.toHaveProperty("tags");
  });

  it("asks in the confirm message about a name with the separator that goes to another target", async () => {
    const folder = mkdtempSync(join(tmpdir(), "kit-"));
    const name = "Weekly sales · Secret margin · Acme";
    const ctx = { settings: { folder, home: join(folder, "home"), targets: new Map([["prod", { name: "prod", n8nUrl: "http://localhost:5678", n8nApiKey: "k" }]]) } } as unknown as Context;
    writeFileSync(join(folder, "named.json"), JSON.stringify(exportAutomation({ name, connections: {}, nodes: [{ name: "Wait", type: "n8n-nodes-base.wait", parameters: {} }] }, "w1")));
    // A stand-in n8n: nothing there yet, and what is created comes back.
    let made = "";
    vi.stubGlobal("fetch", async (url: string, init: { method: string; body?: string }) => {
      if (init.method === "POST") made = JSON.stringify({ ...JSON.parse(init.body!), id: "n1", active: false });
      return new Response(url.includes("/workflows/n1") || init.method === "POST" ? made : '{"data":[]}');
    });
    const answer = await applyAutomation(ctx, "prod", "named.json").finally(() => vi.unstubAllGlobals());
    expect(answer.message).toContain(`“${name}”, may hold the name of a Metric or Workspace. Change it in the file if it does, before you apply it elsewhere or publish it.`);
  });

  it("leaves the builder's own Ziffr address to be filled in, wherever it is written", () => {
    const flow: Workflow = { name: "F", connections: {}, nodes: [{ name: "Send", type: "n8n-nodes-base.httpRequest", parameters: { url: "=https://Ziffr.acme.example:8443/api/v1/metrics", note: "see ziffr.acme.example:8443", other: "https://app.ziffr.net/x" } }] };
    const { flow: made, toFill } = kitFlow(flow, ["https://ziffr.acme.example:8443", "https://app.ziffr.net", undefined]);
    expect(made.nodes[0]!.parameters).toEqual({ url: "=<ziffrUrl>/api/v1/metrics", note: "see <ziffrUrl>", other: "<ziffrUrl>/x" });
    expect(toFill).toEqual([{ node: "Send", field: "ziffrUrl" }]);
  });

  it("replaces only the own host: with any path, not inside a longer name or at another port", () => {
    const at = (url: string) => kitFlow({ name: "F", connections: {}, nodes: [{ name: "Send", type: "n8n-nodes-base.httpRequest", parameters: { note: url } }] }, ["https://ziffr.acme.example"]).flow.nodes[0]!.parameters!.note;
    expect(at("https://ziffr.acme.example/webhook/x")).toBe("<ziffrUrl>/webhook/x");
    expect(at("ziffr.acme.example/workspaces")).toBe("<ziffrUrl>/workspaces");
    for (const other of ["https://ziffr.acme.example.org/x", "https://ziffr.acme.example-2.test/x", "https://ziffr.acme.example:9000/x", "https://ziffrXacme.example/x", "https://my.ziffr.acme.example/x"]) expect(at(other)).toBe(other);
  });

  it("empties a Settings node of every Set version, and refuses a shape it does not know", () => {
    const set = (parameters: object): Workflow => ({ name: "F", connections: {}, nodes: [{ name: "Settings", type: "n8n-nodes-base.set", parameters: parameters as Record<string, unknown> }] });
    const old = set({ fields: { values: [{ name: "apiKey", stringValue: "hunter2hunter2" }, { name: "who", type: "arrayValue", arrayValue: '["ann"]' }, { name: "map", type: "objectValue", objectValue: '{"a":"Contoso"}' }, { name: "n", type: "numberValue", numberValue: 3 }] } });
    const exported = exportAutomation(old, "w1");
    expect(JSON.stringify(exported)).not.toContain("hunter2");
    const { flow, toFill } = kitFlow(exported);
    for (const gone of ["hunter2", "ann", "Contoso"]) expect(JSON.stringify(flow)).not.toContain(gone);
    expect(toFill.map((t) => t.field)).toEqual(["apiKey", "who", "map"]);
    expect(() => kitFlow(set({ somethingNew: [{ v: "Contoso" }] }))).toThrow(/does not know/);
    expect(() => kitFlow(set({ fields: { values: [{ name: "a", secretValue: "x" }] } }))).toThrow(/does not know/);
    const byHand = set({ fields: { values: [{ name: "apiKey", stringValue: "hunter2hunter2" }] } });
    expect(checkKit({ "pack.json": pack, "flows/a.json": JSON.stringify(byHand) }).ok).toBe(false);
  });

  it("carries no web address, cached columns, picked ids or written text of an expression", () => {
    const flow: Workflow = {
      name: "F",
      connections: {},
      nodes: [
        { name: "Hook", type: "n8n-nodes-base.webhook", webhookId: "0a1b2c3d-1111-2222-3333-444455556666", parameters: { path: "contoso-intake" } },
        {
          name: "Sheet",
          type: "n8n-nodes-base.googleSheets",
          parameters: {
            sheetId: "1AbCdEfSheetId",
            columns: { mappingMode: "defineBelow", value: { Total: "={{ $json.total }}", Who: "Contoso", Sum: "={{ 'Contoso' }}" }, matchingColumns: ["Contoso id"], schema: [{ id: "Contoso salary" }] },
            documentId: { __rl: true, mode: "id", value: "={{ \"1AbCdEfDoc\" }}", cachedResultName: "Contoso" },
            range: { __rl: true, mode: "id", value: "={{ $('Hook').item.json.range }}" },
          },
        },
      ],
    };
    const { flow: made } = kitFlow(flow);
    const text = JSON.stringify(made);
    for (const gone of ["contoso", "Contoso", "1AbCdEf", "webhookId", "cachedResult"]) expect(text).not.toContain(gone);
    expect(text).toContain("={{ $json.total }}");
    expect(text).toContain("$('Hook').item.json.range");
    const withId = (node: object) => checkKit({ "pack.json": pack, "flows/a.json": JSON.stringify({ name: "F", connections: {}, nodes: [{ name: "Hook", type: "n8n-nodes-base.webhook", ...node }] }) });
    expect(withId({ webhookId: "abc", parameters: {} }).ok).toBe(false);
    expect(withId({ parameters: { path: "0a1b2c3d-1111-2222-3333-444455556666" } }).ok).toBe(false);
    expect(withId({ parameters: { path: "intake" } }).ok).toBe(true);
  });

  it("is written into the kit's folder, from an export only and inside the work folder", () => {
    const folder = mkdtempSync(join(tmpdir(), "kit-"));
    const ctx = { settings: { folder, targets: new Map() } } as unknown as Context;
    writeFileSync(join(folder, "figures.json"), JSON.stringify(exportAutomation(built, "w1")));
    writeFileSync(join(folder, "plain.json"), JSON.stringify(built));
    const answer = exportToKit(ctx, "figures.json", "kits/figures");
    const written = join(folder, "kits/figures/flows/figures.json");
    expect(existsSync(written)).toBe(true);
    expect(answer).toMatchObject({ report: expect.arrayContaining(["Reads from: googleSheets (your sign-in)"]) });
    expect(readFileSync(written, "utf8")).not.toContain("Contoso");
    expect(() => exportToKit(ctx, "plain.json", "kits/figures")).toThrow(/not an export/);
    expect(() => exportToKit(ctx, "figures.json", "../out")).toThrow(/inside/);

    // Neither the source file's name nor the flow's carries the Metric or Workspace into the kit's file name.
    writeFileSync(join(folder, "secret-margin-acme.json"), JSON.stringify(exportAutomation({ ...built, name: "Weekly sales · Secret margin · Acme" }, "w1")));
    const named = exportToKit(ctx, "secret-margin-acme.json", "kits/figures");
    expect(named).toMatchObject({ file: join(folder, "kits/figures/flows/weekly-sales-w1.json") });
  });
});

describe("a flow's start key and signing secret", () => {
  const start = (startKey: string, signingSecret: string, path = "ziffr-ask-1"): Workflow => ({
    name: "Figures",
    connections: {},
    nodes: [
      { id: "h", name: "Ziffr asks", type: "n8n-nodes-base.webhook", parameters: { path } },
      { id: "k", name: "Start keys", type: "n8n-nodes-base.set", parameters: { assignments: { assignments: [{ name: "startKey", value: startKey }, { name: "signingSecret", value: signingSecret }] } } },
    ],
  });
  const live = start("1f".repeat(32), "2e".repeat(32));
  const secrets = [/1f1f/, /2e2e/];

  it("is in no export, no kit flow and no list of differences", () => {
    const exported = exportAutomation(live, "w1");
    const { flow } = kitFlow(exported);
    // Also a kit flow made straight from the live flow, and values no key shape would catch.
    const short = kitFlow(start("hunter2hunter2", "swordfish-swordfish")).flow;
    const shown = [JSON.stringify(exported), JSON.stringify(flow), JSON.stringify(short), differences(live, start("3d".repeat(32), "4c".repeat(32))).join("\n")];
    for (const text of shown) for (const secret of [...secrets, /3d3d/, /4c4c/, /hunter2|swordfish/]) expect(text).not.toMatch(secret);
    expect(JSON.stringify(flow)).toContain("<fill in startKey>");
    expect(checkKit({ "pack.json": pack, "flows/figures.json": JSON.stringify(flow) })).toMatchObject({ ok: true });
    // A kit that carries a start key of its own is refused.
    expect(checkKit({ "pack.json": pack, "flows/figures.json": JSON.stringify(start("5b".repeat(32), "")) }).ok).toBe(false);
  });

  it("stays the target's own when an export is applied", () => {
    const { body } = plan(exportAutomation(start("3d".repeat(32), "4c".repeat(32), "other"), "w1") as unknown as Workflow, live);
    expect(body.nodes.find((n) => n.name === "Start keys")!.parameters).toEqual(live.nodes[1]!.parameters);
  });
});
