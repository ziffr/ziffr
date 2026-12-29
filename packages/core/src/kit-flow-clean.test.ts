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

  it("removes what was picked from the author's account", () => {
    const flow = { settings: { errorWorkflow: "abc123" }, nodes: [{ name: "Sheet", type: "n8n-nodes-base.googleSheets", parameters: { documentId: { __rl: true, mode: "list", value: "1AbCdEf", cachedResultName: "Jane's salaries", cachedResultUrl: "https://docs.google.com/x" }, sheetName: { __rl: true, mode: "name", value: "={{ $json.tab }}" } } }] };
    const { text, removed } = cleanFlow(JSON.stringify(flow));
    for (const gone of ["abc123", "1AbCdEf", "salaries", "docs.google.com"]) expect(text).not.toContain(gone);
    expect(text).toContain("$json.tab");
    expect(removed).toHaveLength(2);
  });

  it("shows the author's own values and writes new ones", () => {
    const flows = [{ file: "a.json", text: cleanFlow(raw).text }];
    const values = ownValues(flows);
    expect(values).toMatchObject([{ node: "Edit", field: "count", value: "17" }]);
    expect(ownValues([{ file: "a.json", text: withValues("a.json", flows[0].text, new Map([[values[0].id, "0"]])) }])[0].value).toBe("0");
  });
});

describe("what an author typed into Edit Fields", () => {
  const values = (parameters: unknown) => ownValues([{ file: "a.json", text: JSON.stringify({ nodes: [{ name: "Set", type: "n8n-nodes-base.set", parameters }] }) }]).map((v) => v.value);
  const one = (value: unknown) => ({ assignments: { assignments: [{ id: "1", name: "x", type: "string", value }] } });

  it("lists raw JSON mode and shapes it does not know", () => {
    expect(values({ mode: "raw", jsonOutput: '={\n "deals": 17 }' })).toEqual(['={\n "deals": 17 }']);
    expect(values({ mode: "manual", somethingNew: { list: [{ n: 17 }] }, options: {} })).toEqual(["17"]);
  });

  it("takes only whole references and whole blanks for no value", () => {
    expect(values(one("={{ $json.a }} {{ $json.b }}"))).toEqual([]);
    expect(values(one("<your value>"))).toEqual([]);
    for (const typed of ["=17", "=Total {{ $json.a }}", "={{ 17 }}", "Jane, replace-with-care", "<Jane Smith>", "replace-with-care", "your_salary"]) expect(values(one(typed))).toEqual([typed]);
  });

  it("shows long values whole and lists every one", () => {
    expect(values(one("a".repeat(900)))).toEqual(["a".repeat(900)]);
    expect(values({ assignments: { assignments: Array.from({ length: 300 }, (_, i) => ({ name: `f${i}`, value: i })) } })).toHaveLength(300);
  });
});
