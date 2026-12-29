// The cleaner of an n8n export (spec 0142; GLOSSARY: Starter Kit): what it removes, and the author's own values.
import { describe, expect, it } from "vitest";
import { cleanFlow, ownValues, withValues } from "./kit-flow-clean";

const raw = JSON.stringify({
  name: "Figures", id: "1", versionId: "v", meta: { instanceId: "i" }, pinData: { a: [] }, connections: {},
  nodes: [
    { id: "n", name: "Hook", type: "n8n-nodes-base.webhook", webhookId: "w", parameters: { path: "5b0c3a1e-0000-4000-8000-000000000000" } },
    { id: "m", name: "Send", type: "n8n-nodes-base.httpRequest", credentials: { x: { id: "1" } }, parameters: { url: "https://ziffr.mycompany.example/api/v1/values", headerParameters: { parameters: [{ name: "Authorization", value: "Bearer zk_abcdefghijklmnop" }] } } },
    { id: "s", name: "Edit", type: "n8n-nodes-base.set", parameters: { assignments: { assignments: [{ name: "count", value: "17" }, { name: "from", value: "={{ $json.a }}" }] } } },
  ],
});

describe("cleanFlow", () => {
  it("removes ids, credentials, keys and data of the instance, and says so", () => {
    const { text, removed } = cleanFlow(raw);
    for (const gone of ["webhookId", "credentials", "instanceId", "pinData", "versionId", "zk_abcdefghijklmnop", "5b0c3a1e"]) expect(text).not.toContain(gone);
    expect(removed.length).toBeGreaterThan(0);
  });

  it("shows the author's own values and writes new ones", () => {
    const flows = [{ file: "a.json", text: cleanFlow(raw).text }];
    const values = ownValues(flows);
    expect(values).toMatchObject([{ node: "Edit", field: "count", value: "17" }]);
    expect(ownValues([{ file: "a.json", text: withValues("a.json", flows[0].text, new Map([[values[0].id, "0"]])) }])[0].value).toBe("0");
  });
});
