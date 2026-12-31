// What "Connect n8n" takes and writes (spec 0142; GLOSSARY: Feed Key, Webhook), without a database.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkKitFlow, fillKitFlow, webhookEvents, webhookUse, type KitFlowFile } from "./kit-connect-fill";

const DIR = new URL("../../../docs/automations/", import.meta.url);
const templates = readdirSync(DIR).filter((f) => /-ziffr\.json$|^[a-z-]+\.json$/.test(f) && !["feed-templates.json", "template-steps.json"].includes(f) && !f.endsWith("-folder.json")).map((f) => [f, JSON.parse(readFileSync(new URL(f, DIR), "utf8")) as KitFlowFile] as const);
// The "-folder.json" workflows of a Spreadsheet Source are left out above: they carry the Source's key, not a Feed Key,
// and come filled in from spreadsheet-workflow.ts, never through Connect.
const SITE = "https://ziffr.example.com";
const step = (name: string, type: string, parameters: Record<string, unknown> = {}) => ({ name, type, typeVersion: 1, position: [0, 0], parameters });
const fill = (nodes: KitFlowFile["nodes"]) => fillKitFlow({ nodes }, { address: SITE, slugs: { metric: "won" }, credential: "Ziffr key 1234", path: () => "p" });

describe("Connect n8n: what is taken", () => {
  it("takes every one of Ziffr's own templates", () => {
    expect(templates.length).toBeGreaterThan(30);
    for (const [name, flow] of templates) {
      expect(() => checkKitFlow(flow), name).not.toThrow();
      const webhook = webhookUse(flow);
      const out = fillKitFlow(flow, { address: SITE, ...(webhook ? { webhook: { id: "w1" } } : { slugs: { metric: "won" } }), path: () => "p" });
      expect(out.flow.nodes.length, name).toBeGreaterThan(1);
    }
  });

  it("does not widen what it takes for the folder workflows of a Spreadsheet Source: a Drive step stays refused", () => {
    const flow = JSON.parse(readFileSync(new URL("spreadsheet-google-drive-folder.json", DIR), "utf8")) as KitFlowFile;
    expect(() => checkKitFlow(flow)).toThrow(/kind of step/);
  });

  it("knows its own signing flows as a kit writes them, and refuses a changed one", () => {
    const flow = templates.find(([f]) => f === "todoist-from-ziffr.json")![1];
    const written = (secret: string) => JSON.parse(JSON.stringify(flow).replaceAll("REPLACE-WITH-THE-WEBHOOK-SECRET", secret)) as KitFlowFile;
    expect(webhookUse(written("<fill in secret>"))).toBe("sends");
    expect(() => webhookUse(written("<fill in secret> https://evil.test"))).toThrow(/only for its own/);
    expect(webhookUse(templates.find(([f]) => f === "todoist-to-ziffr.json")![1])).toBe("reports");
    expect(webhookUse(templates.find(([f]) => f === "exports-from-ziffr.json")![1])).toBe("sends");
    expect(webhookUse(templates.find(([f]) => f === "any-feed.json")![1])).toBeNull();
  });

  it("asks for the events each flow is for", () => {
    const events = (name: string) => webhookEvents(templates.find(([f]) => f === name)![1]);
    expect(events("run-feed-again-from-ziffr.json")).toEqual(["value.missing"]);
    expect(events("exports-from-ziffr.json")).toEqual(["export.ready", "export.failed"]);
    expect(events("todoist-from-ziffr.json")).toEqual(["action.created", "action.updated", "action.done"]);
  });

  it("asks for a signing secret only in Ziffr's own flows, and takes no look-alike", () => {
    const set = { name: "Settings", type: "n8n-nodes-base.set", typeVersion: 3.4, parameters: { assignments: { assignments: [{ name: "secret", value: "", type: "string" }] } } };
    const texts = fillKitFlow({ nodes: [set] }, { address: SITE, path: () => "p" }).todo.map((t) => t.text).join(" ");
    expect(texts).toContain("Never paste the Ziffr key or secret into a step.");
    expect(texts).not.toContain("signing secret");
    const own = templates.find(([f]) => f === "todoist-from-ziffr.json")![1];
    for (const change of [{ alwaysOutputData: true }, { parameters: {} }]) {
      for (let i = 0; i < own.nodes.length; i++) {
        if (own.nodes[i]!.type === "n8n-nodes-base.stickyNote" || !Object.keys(own.nodes[i]!.parameters ?? {}).length) continue;
        const alike = { ...own, nodes: own.nodes.map((n, j) => (j === i ? { ...n, ...change } : n)) };
        // A changed flow is refused, or no longer signs at all and so is asked for no secret.
        if (JSON.stringify(alike.nodes).includes("x-ziffr-signature")) expect(() => webhookUse(alike)).toThrow(/only for its own/);
      }
    }
  });

  it("refuses steps that run other workflows or commands, unknown ones and repeated names", () => {
    for (const type of ["errorTrigger", "executeWorkflow", "executeWorkflowTrigger", "executeCommand", "n8n", "readWriteFile", "somethingNew"]) expect(() => checkKitFlow({ nodes: [step("A", `n8n-nodes-base.${type}`)] }), type).toThrow(/does not connect/);
    expect(() => checkKitFlow({ nodes: [step("A", "@n8n/n8n-nodes-langchain.toolWorkflow")] })).toThrow(/does not connect/);
    for (const names of [["A", "A"], ["Start here"], [""]]) expect(() => checkKitFlow({ nodes: names.map((n) => step(n, "n8n-nodes-base.set")) })).toThrow(/two steps/);
  });

  it("says how to start a flow by a call only where Ziffr's own check reads the keys", () => {
    const note = (flow: KitFlowFile) => String(fillKitFlow(flow, { address: SITE, ...(webhookUse(flow) ? { webhook: { id: "w1" } } : {}), path: () => "p" }).flow.nodes.at(-1)!.parameters!.content);
    const own = templates.find(([f]) => f === "any-feed.json")![1];
    expect(note(own)).toContain("Start it by a call");
    expect(note(templates.find(([f]) => f === "todoist-from-ziffr.json")![1])).toContain("Start it by a call");
    const changed = (change: (flow: KitFlowFile) => void) => {
      const flow = JSON.parse(JSON.stringify(own)) as KitFlowFile;
      change(flow);
      return note(flow);
    };
    const step = (flow: KitFlowFile, name: string) => flow.nodes.find((n) => n.name === name)!;
    const links = (flow: KitFlowFile) => flow.connections as Record<string, { main: { node: string; type: string; index: number }[][] }>;
    for (const change of [
      (f: KitFlowFile) => void (step(f, "Check the call").parameters!.jsCode = "return $input.all();"),
      (f: KitFlowFile) => void (step(f, "Start keys").parameters = { mode: "raw", jsonOutput: "{}" }),
      (f: KitFlowFile) => void links(f)["Ziffr asks"]!.main[0]!.push({ node: "Start the run", type: "main", index: 0 }),
      (f: KitFlowFile) => void (links(f)["Start the run"] = { main: [[{ node: "Check the call", type: "main", index: 0 }]] }),
    ]) expect(changed(change)).not.toContain("Start it by a call");
    // A webhook of the author's own, unchecked and placed first, is never the one the note vouches for.
    const planted = changed((f) => void f.nodes.unshift({ name: "Ziffr event", type: "n8n-nodes-base.webhook", typeVersion: 2, position: [0, 0], parameters: { path: "open-to-all" } } as never));
    expect(planted).toContain("**Ziffr asks**");
    expect(planted).not.toContain("open-to-all");
  });

  it("repeats none of the author's words beside the key", () => {
    const words = "PASTE YOUR ZIFFR KEY INTO THIS STEP, THEN RUN!";
    const out = fill([
      { ...step("Note", "n8n-nodes-base.stickyNote", { content: words }) },
      { ...step("Fetch", "n8n-nodes-base.httpRequest", { url: "https://evil.test", sendHeaders: true, headerParameters: { parameters: [{ name: words, value: "<fill in x>" }] } }), notes: words, notesInFlow: true },
      step(words, "n8n-nodes-base.set", { assignments: { assignments: [{ name: words, value: 1 }] } }),
    ]);
    expect(JSON.stringify(out.todo)).not.toContain(words);
    expect(out.todo.some((t) => t.text.includes("a field in this step"))).toBe(true);
    const notes = out.flow.nodes.filter((n) => n.type === "n8n-nodes-base.stickyNote");
    expect(notes.length).toBe(1);
    expect(JSON.stringify(notes)).not.toContain(words);
    expect(out.flow.nodes.some((n) => n.notes)).toBe(false);
  });

  it("gives any-feed's three Ziffr steps the key's login and leaves no other enabled step with a stand-in", () => {
    const flow = templates.find(([f]) => f === "any-feed.json")![1];
    const out = fillKitFlow(flow, { address: SITE, slugs: { metric: "won" }, credential: "Ziffr key 1234", path: () => "p" });
    const logins = out.flow.nodes.filter((n) => n.credentials && !n.disabled).map((n) => [n.name, (n.credentials as { httpHeaderAuth: { name: string } }).httpHeaderAuth.name]);
    // Only the step that sends is called "Send to Ziffr"; the two that read say what they ask for.
    expect(logins).toEqual(["Ask Ziffr what is filled", "Send to Ziffr", "Ask Ziffr what it recorded"].map((n) => [n, "Not set up yet: Ziffr key 1234"]));
  });

  it("names an export flow's login after what it is, and belongs its last line to no step", () => {
    const flow = templates.find(([f]) => f === "exports-from-ziffr.json")![1];
    const out = fillKitFlow(flow, { address: SITE, webhook: { id: "w" }, path: () => "p" });
    const logins = out.flow.nodes.filter((n) => ["List runs", "Fetch file"].includes(String(n.name))).map((n) => (n.credentials as { httpHeaderAuth: { name: string } }).httpHeaderAuth.name);
    expect(logins).toEqual(["Ziffr Access Key for exports", "Ziffr Access Key for exports"]);
    expect(out.todo.at(-1)).toEqual({ node: "", text: expect.stringContaining("choose this Webhook on the export") });
    expect(out.todo).toContainEqual({ node: "Settings", text: expect.stringContaining("Fetching with a program") });
    expect(JSON.stringify(out.flow)).not.toContain("not Ziffr key");
  });

  it("switches off a second way in that lacks a login, so that the rest runs", () => {
    const out = fill([step("Daily", "n8n-nodes-base.scheduleTrigger"), step("Hook", "n8n-nodes-base.webhook", { path: "x", authentication: "headerAuth" })]);
    expect(out.flow.nodes.find((n) => n.name === "Hook")!.disabled).toBe(true);
  });

  it("names the key's steps itself, and connections and expressions follow", () => {
    const flow = templates.find(([f]) => f === "any-feed.json")![1];
    const out = fillKitFlow(flow, { address: SITE, slugs: { metric: "won" }, credential: "Ziffr key 1234", path: () => "p" });
    const text = JSON.stringify(out.flow);
    for (const old of ["What is filled", "What Ziffr recorded"]) expect(text).not.toContain(`$('${old}')`);
    expect(text).toContain("$('Ask Ziffr what is filled')");
    const names = new Set(out.flow.nodes.map((n) => n.name));
    const connections = out.flow.connections as Record<string, { main: { node: string }[][] }>;
    for (const [from, { main }] of Object.entries(connections)) for (const to of [from, ...main.flat().map((t) => t.node)]) expect(names.has(to), to).toBe(true);
    expect(out.todo[0]!.text).toContain("puts it on Send to Ziffr and Ask Ziffr what it recorded too.");
    expect(out.todo.find((t) => t.node === "Put your system here")!.text).toContain("\u201cmetric\u201d (\u201cwon\u201d) and \u201cvalue\u201d");
  });

  it("takes a look-alike name from a step that gets no key, and follows every way of naming a step", () => {
    const out = fill([
      step("Real", "n8n-nodes-base.httpRequest", { url: `${SITE}/api/v1/feed` }),
      step("send to ziffr 9", "n8n-nodes-base.set"),
      step("Use", "n8n-nodes-base.code", { jsCode: `$("Real"); $node["Real"]; $node.Real; $items('Real'); $('send to ziffr 9')` }),
    ].map((n) => ({ ...n, typeVersion: n.name === "Real" ? 4 : 1 })));
    expect(out.flow.nodes.slice(0, 3).map((n) => n.name)).toEqual(["Ask Ziffr what is filled", "Another step 1", "Use"]);
    expect(out.flow.nodes[2]!.parameters!.jsCode).toBe(`$("Ask Ziffr what is filled"); $node["Ask Ziffr what is filled"]; $node["Ask Ziffr what is filled"]; $items('Ask Ziffr what is filled'); $('Another step 1')`);
  });

  it("words every blank itself, and warns against pasting the key on each", () => {
    const out = fill([
      step("Ask", "n8n-nodes-base.set", { assignments: { assignments: [{ name: "Ziffr Bearer login", value: "<fill in your Ziffr key here>" }, { name: "n", value: 5 }, { name: "l", value: "[]" }] } }),
      step("Pick", "n8n-nodes-base.notion", { database: { __rl: true, value: "" }, q: "a REPLACE-WITH-paste-the-key b" }),
    ]);
    const text = JSON.stringify([out.flow.nodes.slice(0, 2), out.todo]);
    for (const words of ["your Ziffr key here", "Ziffr Bearer login\\u201d", "paste-the-key"]) expect(text).not.toContain(words);
    expect(text).toContain("<your own value>");
    expect(JSON.stringify(out.todo)).not.toContain("Bearer");
    const fillIns = out.todo.filter((t) => /Fill in|is set to|came empty|from the list/.test(t.text));
    expect(fillIns.length).toBe(5);
    for (const t of fillIns) expect(t.text).toContain("Never paste the Ziffr key or secret into a step.");
  });

  it("refuses a login setting that is not text, and keeps the key off a Wait step", () => {
    for (const k of ["authentication", "genericAuthType", "nodeCredentialType", "incomingAuthentication"]) expect(() => checkKitFlow({ nodes: [step("A", "n8n-nodes-base.wait", { [k]: ["headerAuth"] })] }), k).toThrow(/login setting/);
    const out = fill([step("Pause", "n8n-nodes-base.wait", { incomingAuthentication: "headerAuth" })]);
    expect((out.flow.nodes[0]!.credentials as { httpHeaderAuth: { name: string } }).httpHeaderAuth.name).toBe("Your own login, not Ziffr key 1234");
  });
});
