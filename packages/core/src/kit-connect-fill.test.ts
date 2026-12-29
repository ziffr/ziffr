// What "Connect n8n" takes and writes (spec 0142; GLOSSARY: Feed Key, Webhook), without a database.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkKitFlow, fillKitFlow, webhookUse, type KitFlowFile } from "./kit-connect-fill";

const DIR = new URL("../../../docs/automations/", import.meta.url);
const templates = readdirSync(DIR).filter((f) => /-ziffr\.json$|^[a-z-]+\.json$/.test(f) && !["feed-templates.json", "template-steps.json"].includes(f)).map((f) => [f, JSON.parse(readFileSync(new URL(f, DIR), "utf8")) as KitFlowFile] as const);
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

  it("knows its own signing flows as a kit writes them, and refuses a changed one", () => {
    const flow = templates.find(([f]) => f === "todoist-from-ziffr.json")![1];
    const written = (secret: string) => JSON.parse(JSON.stringify(flow).replaceAll("REPLACE-WITH-THE-WEBHOOK-SECRET", secret)) as KitFlowFile;
    expect(webhookUse(written("<fill in secret>"))).toBe("sends");
    expect(() => webhookUse(written("<fill in secret> https://evil.test"))).toThrow(/only for its own/);
    expect(webhookUse(templates.find(([f]) => f === "todoist-to-ziffr.json")![1])).toBe("reports");
    expect(webhookUse(templates.find(([f]) => f === "exports-from-ziffr.json")![1])).toBe("sends");
    expect(webhookUse(templates.find(([f]) => f === "any-feed.json")![1])).toBeNull();
  });

  it("asks for a signing secret only in Ziffr's own flows, and takes no look-alike", () => {
    const set = { name: "Settings", type: "n8n-nodes-base.set", typeVersion: 3.4, parameters: { assignments: { assignments: [{ name: "secret", value: "", type: "string" }] } } };
    const texts = fillKitFlow({ nodes: [set] }, { address: SITE, path: () => "p" }).todo.map((t) => t.text).join(" ");
    expect(texts).toContain("No Ziffr key or Webhook secret belongs in this step.");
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
    expect(logins).toEqual(["What is filled", "Send to Ziffr", "What Ziffr recorded"].map((n) => [n, "Ziffr key 1234"]));
  });

  it("switches off a second way in that lacks a login, so that the rest runs", () => {
    const out = fill([step("Daily", "n8n-nodes-base.scheduleTrigger"), step("Hook", "n8n-nodes-base.webhook", { path: "x", authentication: "headerAuth" })]);
    expect(out.flow.nodes.find((n) => n.name === "Hook")!.disabled).toBe(true);
  });
});
