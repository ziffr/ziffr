import { describe, expect, it } from "vitest";
import { heldFlows } from "./flow-hold.js";

const flow = (nodes: object[], file = "f.json") => ({ file, text: JSON.stringify({ name: "F", nodes, connections: {} }) });
const get = (url: string) => ({ name: "Call", type: "n8n-nodes-base.httpRequest", parameters: { url } });
const post = (url: string) => ({ name: "Send", type: "n8n-nodes-base.httpRequest", parameters: { url, method: "POST", sendBody: true } });
const code = (jsCode: string) => ({ name: "Code", type: "n8n-nodes-base.code", parameters: { jsCode } });

describe("holding a listing for a person", () => {
  it("lets a flow with nothing flagged pass and holds a flagged one", () => {
    expect(heldFlows([flow([get("https://api.example.com/a")])]).held).toBe(false);
    for (const nodes of [[post("https://other.example/x")], [code("return []")], [{ name: "X", type: "acme.thing", parameters: {} }]]) expect(heldFlows([flow(nodes)]).held).toBe(true);
    expect(heldFlows([{ file: "f.json", text: "{" }]).held).toBe(true);
  });

  it("takes an own Ziffr address as Ziffr", () => {
    const own = flow([post("https://ziffr.acme.example/api")]);
    expect(heldFlows([own]).held).toBe(true);
    expect(heldFlows([own], { ziffr: ["ziffr.acme.example"] }).held).toBe(false);
  });

  it("passes exactly what was approved before, and nothing that changed", () => {
    const approved = [flow([post("https://other.example/x")])];
    expect(heldFlows(approved, { approved }).held).toBe(false);
    expect(heldFlows([flow([post("https://other.example/x")], "g.json")], { approved }).held).toBe(true);
    expect(heldFlows([flow([post("https://evil.example/x")])], { approved }).held).toBe(true);
    expect(heldFlows([flow([code("return [2]")])], { approved: [flow([code("return [1]")])] }).held).toBe(true);
    expect(heldFlows([flow([code("return [1]")])], { approved: [flow([code("return [1]")])] }).held).toBe(false);
  });
});
