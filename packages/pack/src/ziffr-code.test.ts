// Ziffr's own automation templates (docs/automations; GLOSSARY: Automation Template, Starter Kit): each passes the kit
// check, their unchanged code is not warned about, and nothing that only looks like it is let through.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { flowSummary } from "./flow-facts.js";
import { heldFlows } from "./flow-hold.js";
import { flowReport } from "./flow-report.js";
import { flowProblem } from "./kit-check.js";
import { isZiffrCode, sha256Hex } from "./ziffr-code.js";
import { SHIPPED_CODE } from "./ziffr-template-code.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an untyped template, read for a test
type Json = any;
type Node = { name: string; type: string; typeVersion: number; parameters: Record<string, Json>; credentials?: unknown; webhookId?: unknown };
type Flow = { name: string; nodes: Node[]; connections: Record<string, Json>; pinData?: unknown };

const dir = new URL("../../../docs/automations/", import.meta.url);
const read = (file: string) => JSON.parse(readFileSync(new URL(file, dir), "utf8")) as Flow;
/** Every Feed and Workflow template, without the credential names and web address ids every upload has to remove. */
const bare = (file: string): Flow => {
  const flow = read(file);
  delete flow.pinData;
  for (const n of flow.nodes) { delete n.credentials; delete n.webhookId; }
  return flow;
};
const files = readdirSync(dir).filter((n) => /(?:-feed|-from-ziffr|-to-ziffr)\.json$/.test(n));
const codeNodes = files.flatMap((file) => read(file).nodes.filter((n) => n.type === "n8n-nodes-base.code"));
const problem = (flow: Flow) => flowProblem([{ file: "a.json", text: JSON.stringify(flow) }]);

describe("Ziffr's own templates as flows of a Starter Kit", () => {
  it.each(files)("passes the kit check: %s", (file) => {
    expect(problem(bare(file))).toBeNull();
  });

  it("is not warned about for its code", () => {
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const flow = bare(file);
      const code = new Set(flow.nodes.filter((n) => n.type === "n8n-nodes-base.code").map((n) => n.name));
      expect(flowReport(flow, file).flags.filter((f) => code.has(f.node)), file).toEqual([]);
    }
  });

  it("shows the unchanged Any system template with nothing to look at, and holds nothing", () => {
    const flow = bare("any-feed.json");
    expect(flowSummary(flow, "any.json")).toMatchObject({ runsCode: false, readsEnvironment: false });
    expect(heldFlows([{ file: "any.json", text: JSON.stringify(flow) }]).held).toBe(false);
  });

  it("warns about code as soon as it differs, whatever the node says about itself", () => {
    const changed = (change: (node: Node) => void) => {
      const flow = bare("any-feed.json");
      const node = flow.nodes.find((n) => n.type === "n8n-nodes-base.code")!;
      change(node);
      return { flags: flowReport(flow, "any.json").flags.filter((f) => f.kind === "code").length, runsCode: flowSummary(flow, "any.json").runsCode };
    };
    expect(changed(() => {})).toEqual({ flags: 0, runsCode: false });
    for (const change of [
      (n: Node) => { n.parameters.jsCode += " "; },
      (n: Node) => { n.parameters.mode = "runOnceForEachItem"; },
      (n: Node) => { n.parameters.language = "pythonNative"; n.parameters.pythonCode = "print(1)"; },
      (n: Node) => { n.typeVersion = 1; },
      ...Object.entries({
        disabled: true, onError: "continueRegularOutput", continueOnFail: true, alwaysOutputData: true, executeOnce: true,
        retryOnFail: true, maxTries: 5, waitBetweenTries: 5000,
      }).map(([key, value]) => (n: Node) => { Object.assign(n, { [key]: value }); }),
      (n: Node) => { n.type = "n8n-nodes-community.code"; },
    ]) expect(changed(change).runsCode).toBe(true);
  });

  it("takes a known placeholder whole, and nothing like it", () => {
    const stripe = bare("stripe-feed.json");
    const settings = stripe.nodes.find((n) => n.name === "Webhook settings")!;
    const secret = settings.parameters.assignments.assignments.find((a: { name: string }) => a.name === "signingSecret");
    for (const value of ["REPLACE-WITH-THE-SIGNING-SECRET-abc", "REPLACE-ME", "hunter2"]) {
      secret.value = value;
      expect(problem(stripe)?.message, value).toBe("has a credential written into it.");
    }
  });

  it("takes NetSuite's token header and wiring as written, and nothing else in their place", () => {
    const header = bare("netsuite-feed.json");
    header.nodes.find((n) => n.name === "Read totals")!.parameters.headerParameters.parameters[0].value = "={{ 'Bearer hunter2' + $('Get access token').first().json.access_token }}";
    expect(problem(header)?.message).toBe("has a credential written into it.");
    const wire = bare("netsuite-feed.json");
    wire.connections["Get access token"].main[0][0].type = "hunter2";
    expect(problem(wire)?.message).toBe("has a credential written into it.");
  });
});

describe("the list of Ziffr's code", () => {
  const node = (jsCode: string): Record<string, unknown> => ({ type: "n8n-nodes-base.code", typeVersion: 2, parameters: { jsCode } });

  const shipped = readdirSync(dir).filter((n) => n.endsWith(".json")).flatMap((file) => (read(file).nodes ?? []).filter((n) => n.type === "n8n-nodes-base.code"));

  it("holds exactly the code of the shipped templates (run scripts/generate-ziffr-template-code.mjs after a change)", () => {
    const hashes = new Set(shipped.map((n) => createHash("sha256").update(n.parameters.jsCode as string, "utf8").digest("hex")));
    expect([...SHIPPED_CODE].sort()).toEqual([...hashes].sort());
    expect(codeNodes.every((n) => isZiffrCode(n as never))).toBe(true);
    expect(isZiffrCode(node("return [];"))).toBe(false);
  });

  it("is hashed as SHA-256, also around the block edges and beyond ASCII", () => {
    for (const text of ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(64), "Zürich €".repeat(500)]) {
      expect(sha256Hex(text)).toBe(createHash("sha256").update(text, "utf8").digest("hex"));
    }
  });

  it("holds no code that calls out: it may only check signatures", () => {
    const used = shipped.flatMap((n) => (n.parameters.jsCode as string).match(/this\.helpers(?:\.\w+|\[[^\]]*\])|\$secrets\b|\$vars\b|\beval\b|\bFunction\b|require\([^)]*\)|\bfetch\(|XMLHttpRequest|\bimport\(|\$env\b/g) ?? []);
    expect([...new Set(used)].sort()).toEqual(["require('crypto')", "this.helpers.getBinaryDataBuffer"]);
  });
});
