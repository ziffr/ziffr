// The cleaner of an n8n export (spec 0142; GLOSSARY: Starter Kit): what it removes, and the author's own values.
import { describe, expect, it } from "vitest";
import { refusedIn } from "@ziffr/pack/kit-secrets";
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
    const count = values.find((v) => v.field === "count")!;
    expect(count).toMatchObject({ node: "Edit", value: "17" });
    expect(ownValues([{ file: "a.json", text: withValues("a.json", flows[0].text, new Map([[count.id, "0"]])) }]).find((v) => v.id === count.id)!.value).toBe("0");
  });
});

describe("what an author typed into Edit Fields", () => {
  const values = (parameters: unknown) => ownValues([{ file: "a.json", text: JSON.stringify({ nodes: [{ name: "Set", type: "n8n-nodes-base.set", parameters }] }) }]).map((v) => v.value).filter((v) => v !== "Set" && v !== "x" && !/^f\d+$/.test(v));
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

const flowOf = (...nodes: unknown[]) => [{ file: "a.json", text: JSON.stringify({ name: "Figures", nodes, connections: {} }) }];
const step = (parameters: unknown, more: object = {}) => ({ name: "Call", type: "n8n-nodes-base.httpRequest", parameters, ...more });
const listed = (...nodes: unknown[]) => ownValues(flowOf(...nodes)).map((v) => v.value);

describe("everything an author could have typed, outside Edit Fields too", () => {
  it("lists parameters, notes, step names and the flow's name, without settings and references", () => {
    const all = listed(step({ method: "POST", operation: "append", url: "https://x.example/?k=s3cret", jsCode: "const pw = 'hunter2';\nreturn 1;", jsonBody: '{"who":"Jane"}', options: { timeout: 5000 }, text: "={{ $json.a }}", conditions: { options: { version: 2 }, conditions: [{ id: "9", leftValue: "={{ $json.a }}", rightValue: "Acme Ltd", operator: { type: "string", operation: "equals" } }] } }, { notes: "Ask Jane" }));
    expect(all).toEqual(["Figures", "Call", "Ask Jane", "https://x.example/?k=s3cret", "const pw = 'hunter2';\nreturn 1;", '{"who":"Jane"}', "5000", "Acme Ltd"]);
    expect(listed(step({ method: "Jane Smith" }))).toContain("Jane Smith");
  });

  it("replaces or empties what is listed, and leaves step names alone", () => {
    const [{ text }] = flowOf(step({ url: "https://x.example" }, { notes: "Ask Jane" }));
    const ids = new Map(ownValues([{ file: "a.json", text }]).map((v) => [v.id, ""]));
    expect(ownValues([{ file: "a.json", text: withValues("a.json", text, ids) }]).map((v) => v.value)).toEqual(["Call"]);
  });

  it("lists a column mapper's columns and values, and drops its schema", () => {
    const sheet = step({ columns: { mappingMode: "defineBelow", value: { "Salary of Jane": "90000" }, matchingColumns: ["Email"], schema: [{ id: "Secret column" }] } });
    const { text, removed } = cleanFlow(flowOf(sheet)[0].text);
    for (const gone of ["Secret column", "matchingColumns", "schema"]) expect(text).not.toContain(gone);
    expect(removed).toHaveLength(1);
    expect(listed(sheet)).toEqual(expect.arrayContaining(["Salary of Jane", "90000"]));
  });

  it("blanks header and query values unless the name is known to be harmless", () => {
    const { text } = cleanFlow(flowOf(step({ headerParameters: { parameters: [{ name: "X-Key", value: "abc123def" }, { name: "Accept", value: "application/json" }] }, queryParametersUi: { parameter: [{ name: "sig", value: "zzz9" }, { name: "limit", value: "10" }] }, jsonHeaders: '{"apikey2":"qqq777"}' }))[0].text);
    for (const gone of ["abc123def", "zzz9", "qqq777"]) expect(text).not.toContain(gone);
    for (const kept of ["application/json", '"10"']) expect(text).toContain(kept);
  });

  it("removes Feed Keys from lists, names, field names and new values", () => {
    const key = `zk_0123456789ab_${"A".repeat(24)}`;
    const raw = JSON.stringify({ name: `Send ${key}`, nodes: [{ name: `Call ${key}`, type: "n8n-nodes-base.code", parameters: { list: [key], [key]: "1" } }], connections: { [`Call ${key}`]: { main: [[{ node: `Call ${key}` }]] } } });
    expect(cleanFlow(raw).text).not.toContain(key);
    expect(refusedIn(key, "flow")).not.toEqual([]);
  });

  it("takes no column or field the author named like a setting for one, numbers and switches too", () => {
    const value = { resource: "payroll", version: 4711, type: "salaried", id: "jane-s", mode: true, operator: { type: "boss" }, options: { x: false } };
    const out = listed(step({ columns: { mappingMode: "defineBelow", value } }));
    expect(out).toEqual(expect.arrayContaining(["resource", "payroll", "version", "4711", "type", "salaried", "id", "jane-s", "true", "boss", "false"]));
    expect(listed(step({ body: { resource: "payroll", id: "jane-s", on: true } }))).toEqual(expect.arrayContaining(["payroll", "jane-s", "true"]));
  });

  it("leaves out settings and switches where n8n keeps them, and writes a switch back as one", () => {
    const flow = flowOf(step({ method: "POST", sendBody: true, options: { allowUnauthorizedCerts: true }, documentId: { __rl: true, mode: "list", value: "" }, conditions: { options: { version: 2, caseSensitive: true }, combinator: "and", conditions: [{ id: "a1", operator: { type: "string", operation: "equals", singleValue: true } }] }, extra: { flag: true } }));
    const values = ownValues(flow);
    expect(values.map((v) => v.value)).toEqual(["Figures", "Call", "true"]);
    expect(withValues("a.json", flow[0].text, new Map([[values[2].id, "false"]]))).toContain('"flag":false');
  });
});

describe("what the review does not show", () => {
  it("builds the connections anew and drops the time zone", () => {
    const raw = JSON.stringify({ settings: { timezone: "Europe/Berlin", executionOrder: "v1" }, nodes: [{ name: "A" }, { name: "B" }], connections: {
      A: { main: [null, [{ node: "B", type: "main", index: 0, note: "Jane" }, { node: "Jane Smith", type: "main", index: 0 }, { node: "B", type: "Jane", index: 0 }]], "Jane Doe": [] },
      "Old step of Jane": { main: [[{ node: "B", type: "main", index: 0 }]] },
    } });
    const { text } = cleanFlow(raw);
    expect(JSON.parse(text)).toMatchObject({ settings: { executionOrder: "v1" }, connections: { A: { main: [[], [{ node: "B", type: "main", index: 0 }]] } } });
    expect(text).not.toMatch(/Jane|Berlin/);
    expect(cleanFlow(text).text).toBe(text);
  });

  it("lists references that carry a quoted name", () => {
    for (const typed of ['={{ $json["Bonus Jane Smith"] }}', "={{ $('Jane Smith').item.json.a }}"]) expect(listed(step({ text: typed }))).toContain(typed);
    expect(listed(step({ text: "={{ $json.a[0] }}" }))).toEqual(["Figures", "Call"]);
  });
});
