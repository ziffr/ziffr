// Flows sent beside a Starter Kit (spec 0005; GLOSSARY: Starter Kit, Kit Offer): Ziffr's own templates are taken as they are.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkedFlows } from "./kit-flow-files";

const folder = new URL("../../../docs/automations/", import.meta.url);
const templates = readdirSync(folder).filter((f) => f.endsWith(".json") && !["feed-templates.json", "template-steps.json"].includes(f));
const pack = JSON.stringify({ format: "ziffr.pack/1", id: "acme/flows", author: { name: "Acme" }, license: "MIT", summary: "Flows.", contents: { metrics: [{ key: "won", metric: { format: "ziffr.metric/1", name: "Won deals", description: "Deals won.", period: "month", aggregation: "sum", polarity: "higher" } }] }, name: "Flows", version: "1.0.0" });

describe("checkedFlows", () => {
  it("takes every shipped template as it is, without its logins and web address ids", async () => {
    expect(templates.length).toBeGreaterThan(20);
    for (const file of templates) {
      const [kept] = (await checkedFlows(pack, { [file]: readFileSync(new URL(file, folder), "utf8") }))!;
      expect(kept!.text, file).not.toContain('"credentials"');
      expect(kept!.text, file).not.toContain('"webhookId":"');
    }
  });

  it("still refuses a secret written into a flow", async () => {
    // Put together here: the secret scan refuses a key shape written out, even a made-up one.
    const fake = ["sk", "live", "4eC39HqLyjWZpTq2"].join("_");
    const node = { name: "Call", type: "n8n-nodes-base.httpRequest", typeVersion: 4, position: [0, 0], webhookId: "x", credentials: {}, parameters: { url: "https://example.com", headerParameters: { parameters: [{ name: "Authorization", value: `Bearer ${fake}` }] } } };
    await expect(checkedFlows(pack, { "a.json": { name: "a", nodes: [node], connections: {} } })).rejects.toThrow(/cannot be taken/);
  });
});
