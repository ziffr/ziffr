import { describe, expect, it } from "vitest";
import { checkCarriedFlows, flowRef } from "./carried-flows.js";
import { handOverFields, newToken, readHandOver } from "./marketplace-publish.js";
import { checkPack } from "./pack.js";

const flow = { file: "weekly.json", text: JSON.stringify({ name: "Weekly", nodes: [{ name: "Call", type: "n8n-nodes-base.httpRequest", parameters: { url: "https://api.example.com/v1" } }], connections: {} }) };
const doc = (more: object = {}) => JSON.stringify({ format: "ziffr.pack/9", id: "acme/kit", name: "Kit", version: "1.0.0", summary: "A kit.", author: { name: "Acme" }, license: "CC-BY-4.0", ziffr: ">=0.59", contents: { metrics: [] }, flows: [flowRef(flow)], ...more });
describe("flows carried beside a Starter Kit", () => {
  const file = doc({ contents: { templates: [{ key: "t", template: { format: "ziffr.dashboard-template/1", name: "T", widgets: [] } }] } });

  it("needs the Ziffr that reads them, each name once", () => {
    for (const bad of [doc({ ziffr: ">=0.58" }), doc({ flows: [flowRef(flow), flowRef(flow)] }), doc({ flows: [] }), doc({ flows: [{ file: "../x.json", sha256: flowRef(flow).sha256 }] })]) expect(checkPack(bad).ok).toBe(false);
  });

  it("takes exactly the listed texts", () => {
    const pack = { ...JSON.parse(file), flows: [flowRef(flow)] };
    expect(checkCarriedFlows(pack, [flow])).toEqual({ ok: true, flows: [flow] });
    for (const carried of [undefined, [], [{ ...flow, text: `${flow.text} ` }], [{ ...flow, file: "other.json" }], [flow, flow], "x"]) expect(checkCarriedFlows(pack, carried).ok).toBe(false);
    expect(checkCarriedFlows({ ...pack, flows: undefined }, [flow]).ok).toBe(false);
  });

  it("refuses a flow with credentials, even one that is listed", () => {
    const secret = { file: "weekly.json", text: JSON.stringify({ name: "W", nodes: [{ name: "Call", type: "n8n-nodes-base.httpRequest", parameters: {}, credentials: { httpHeaderAuth: { id: "1", name: "k" } } }], connections: {} }) };
    expect(checkCarriedFlows({ ...JSON.parse(file), flows: [flowRef(secret)] }, [secret]).ok).toBe(false);
  });

  it("is not let through by a Pack file with many problems, and refuses rather than throws", () => {
    const made = (nodes: unknown[]) => ({ file: "weekly.json", text: JSON.stringify({ name: "W", nodes, connections: {} }) });
    const noisy = { ...JSON.parse(file), ...Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`odd${i}`, "a@b.example"])) };
    for (const bad of [made([{ name: "Call", type: "n8n-nodes-base.httpRequest", parameters: { password: "hunter2hunter2" } }]), made([null])])
      expect(checkCarriedFlows({ ...noisy, flows: [flowRef(bad)] }, [bad]).ok).toBe(false);
  });

  it("refuses a Ziffr call on a written address other than ziffr.net", () => {
    const made = (url: string, set = "") => {
      const nodes = [{ name: "Settings", type: "n8n-nodes-base.set", parameters: { assignments: { assignments: [{ name: "ziffrUrl", value: set }] } } }, { name: "Call", type: "n8n-nodes-base.httpRequest", parameters: { url } }];
      return { file: "weekly.json", text: JSON.stringify({ name: "W", nodes, connections: {} }) };
    };
    const ok = (f: ReturnType<typeof made>) => checkCarriedFlows({ ...JSON.parse(file), flows: [flowRef(f)] }, [f]).ok;
    for (const good of [made("https://app.ziffr.net/api/v1/metrics"), made("<ziffrUrl>/api/v1/metrics"), made("={{ $('Settings').item.json.ziffrUrl }}/api/v1/metrics", "<ziffrUrl>")]) expect(ok(good)).toBe(true);
    for (const bad of [made("https://me.example.org/api/v1/metrics"), made("=https://me.example.org:8443/ziffr/api/v1/feed/observations"), made("x", "https://me.dyndns.example")]) expect(ok(bad)).toBe(false);
  });

  it("reads a long adversarial text quickly", () => {
    const text = "https://a.example/".repeat(20000) + "https://" + "a@".repeat(50000) + "/api".repeat(20000);
    const bad = { file: "weekly.json", text: JSON.stringify({ name: "W", nodes: [{ name: "Call", type: "n8n-nodes-base.httpRequest", parameters: { note: text.slice(0, 200000) } }], connections: {} }) };
    const start = Date.now();
    checkCarriedFlows({ ...JSON.parse(file), flows: [flowRef(bad)] }, [bad]);
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it("travels in the hand-over", () => {
    const origin = "https://ziffr.example";
    const fields = handOverFields(file, origin, newToken(), [flow]);
    if (!fields.ok) throw new Error("fields");
    const read = readHandOver(new URLSearchParams(fields.value as Record<string, string>).toString(), origin);
    expect(read.ok && read.value.flows).toEqual([flow]);
    const none = handOverFields(file, origin, newToken());
    expect(none.ok && "flows" in none.value).toBe(false);
  });
});
