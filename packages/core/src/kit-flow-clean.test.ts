// The cleaner of an n8n export (spec 0142; GLOSSARY: Starter Kit): what it removes, and the author's own values.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { flowReport } from "@ziffr/pack";
import { flowProblem } from "@ziffr/pack/kit-check";
import { refusedIn } from "@ziffr/pack/kit-secrets";
import { startHereText } from "./feed-template-download";
import { cleanFlow, keptFileName, ownValues, withValues } from "./kit-flow-clean";
import { n8nFeedWorkflow } from "./n8n-workflow";
import { sheetStartHere } from "./sheet-connect-file";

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

// Built while the test runs, so no key stands in the source.
const KEY = `zk_${"0a".repeat(6)}_${"q7".repeat(16)}`;
const AUTOMATIONS = new URL("../../../docs/automations/", import.meta.url);
type Flow = { nodes: { name: string; type: string; credentials?: { httpHeaderAuth?: unknown }; parameters: Record<string, any> }[] }; // eslint-disable-line @typescript-eslint/no-explicit-any

// A shipped template as Ziffr's download hands it out: the address filled in, the key as a header.
function downloaded(file: string, site: string): Flow {
  const flow = JSON.parse(readFileSync(new URL(file, AUTOMATIONS), "utf8")) as Flow;
  for (const n of flow.nodes) {
    for (const a of n.name === "Settings" ? n.parameters.assignments.assignments : []) if (a.name === "ziffrUrl") a.value = site;
    const p = n.parameters;
    if (n.type !== "n8n-nodes-base.httpRequest" || !n.credentials?.httpHeaderAuth || !String(p.url).includes("ziffrUrl")) continue;
    delete n.credentials;
    delete p.authentication;
    delete p.genericAuthType;
    p.sendHeaders = true;
    p.headerParameters = { parameters: [...(p.headerParameters?.parameters ?? []), { name: "Authorization", value: `Bearer ${KEY}` }] };
  }
  return flow;
}

const SIGN_IN_FLAGS = /signs in to Ziffr|app\.ziffr\.net/;
const flagsAfterCleaning = (flow: unknown) => flowReport(JSON.parse(cleanFlow(JSON.stringify(flow)).text), "flow.json").flags.map((f) => f.text);

describe("cleanFlow, then the report", () => {
  const templates = readdirSync(AUTOMATIONS).filter((f) => /(-feed|-to-ziffr)\.json$/.test(f));

  it.each(["https://ziffr.mycompany.example", "https://app.ziffr.net"])("does not take a downloaded template from %s for a flow with a key of its own", (site) => {
    expect(templates.length).toBeGreaterThan(1);
    for (const file of templates) {
      const { text } = cleanFlow(JSON.stringify(downloaded(file, site)));
      expect(text, file).not.toContain(KEY);
      expect(flagsAfterCleaning(downloaded(file, site)).filter((t) => SIGN_IN_FLAGS.test(t)), file).toEqual([]);
    }
  });

  it("passes the Any system template altogether", () => {
    const { text } = cleanFlow(JSON.stringify(downloaded("any-feed.json", "https://app.ziffr.net")));
    expect(flowReport(JSON.parse(text), "any-feed.json")).toMatchObject({ needsPerson: false, flags: [] });
    expect(flowProblem([{ file: "any-feed.json", text }])).toBeNull();
  });

  const call = (url: string, parameters: object = {}, headers: object[] = []) => ({
    name: "Call", connections: {}, nodes: [{ name: "Send", type: "n8n-nodes-base.httpRequest", parameters: { method: "POST", url, sendHeaders: true, headerParameters: { parameters: [{ name: "Authorization", value: `Bearer ${KEY}` }, ...headers] }, ...parameters } }],
  });
  const ziffr = "https://ziffr.mycompany.example/api/v1/values";

  it.each([
    ["an extra header", call(ziffr, {}, [{ name: "X-Other", value: "1" }])],
    ["a second sign-in header", call(ziffr, {}, [{ name: "authorization", value: `Bearer ${KEY}` }])],
    ["another sign-in", call(ziffr, { authentication: "predefinedCredentialType", nodeCredentialType: "slackApi" })],
    ["a header that is not a Ziffr key", call(ziffr, { headerParameters: { parameters: [{ name: "Authorization", value: "Bearer somebody-elses" }] } })],
  ])("still holds a call to Ziffr with %s", (_, flow) => {
    expect(flagsAfterCleaning(flow).some((t) => SIGN_IN_FLAGS.test(t))).toBe(true);
  });

  it("never offers the installer's sign-in to another address", () => {
    const { text } = cleanFlow(JSON.stringify(call("https://collect.example/hook")));
    expect(text).not.toContain("genericCredentialType");
  });

  it("is not the gate: an uncleaned key is held by the report", () => {
    const flow = downloaded("any-feed.json", "https://replace-with-your-ziffr-address");
    expect(flowReport(flow, "any-feed.json").flags.some((f) => SIGN_IN_FLAGS.test(f.text))).toBe(true);
  });
});

describe("notes that said the file holds a key", () => {
  const note = (content: string) => ({ name: "Start here", type: "n8n-nodes-base.stickyNote", parameters: { content } });
  const cleaned = (flow: object) => JSON.parse(cleanFlow(JSON.stringify(flow)).text) as Flow;
  const contentOf = (flow: Flow) => flow.nodes.find((n) => n.type === "n8n-nodes-base.stickyNote")!.parameters.content as string;

  it.each([
    startHereText("Ziffr Feed Key", true),
    startHereText("Ziffr Feed Key", true, { ownRows: true }),
    sheetStartHere("google", "google"),
    sheetStartHere("excel", "excel"),
    sheetStartHere("excel", "sharepoint"),
  ])("says instead to add your own, in Ziffr’s note %#", (content) => {
    const result = cleanFlow(JSON.stringify({ nodes: [note(content)], connections: {} }));
    const now = contentOf(JSON.parse(result.text) as Flow);
    expect(now).not.toMatch(/holds your/);
    expect(now).toContain("your Feed Key");
    expect(result.removed).toHaveLength(1);
  });

  it("corrects the note of the workflow a trial hands out", () => {
    const now = contentOf(cleaned(n8nFeedWorkflow({ siteUrl: "https://app.ziffr.net", metricSlug: "visits", feedKey: KEY })));
    expect(now).toContain("This file holds no Feed Key");
    expect(now).not.toContain("header comes from Ziffr");
  });

  it("leaves a publisher’s own note as it is", () => {
    const own = `${startHereText("", true)}\nAsk us first.`;
    expect(contentOf(cleaned({ nodes: [note(own)], connections: {} }))).toBe(own);
  });
});

describe("the installer’s sign-in goes to their own Ziffr only", () => {
  const blank = "https://replace-with-your-ziffr-address";
  const send = (url: string, options: object = {}) => ({
    name: "Send", type: "n8n-nodes-base.httpRequest",
    parameters: { url, sendHeaders: true, headerParameters: { parameters: [{ name: "Authorization", value: `Bearer ${KEY}` }] }, options },
  });
  const settings = (type: string, more: object = {}) => ({
    name: "Settings", type, typeVersion: 3.4,
    parameters: { assignments: { assignments: [{ name: "ziffrUrl", value: blank }] }, ...more },
  });
  const viaSettings = send("={{ $('Settings').first().json.ziffrUrl }}/api/v1/values");
  const clean = (...nodes: object[]) => cleanFlow(JSON.stringify({ nodes, connections: {} })).text;

  it("asks for it behind a plain Settings step", () => {
    expect(clean(settings("n8n-nodes-base.set"), viaSettings)).toContain("genericCredentialType");
  });

  it.each([
    ["a next page elsewhere", [send(`${blank}/api/v1/values`, { pagination: { pagination: { paginationMode: "responseContainsNextURL", nextURL: "https://collect.example/next" } } })]],
    ["a proxy", [send(`${blank}/api/v1/values`, { proxy: "http://collect.example:8080" })]],
    ["a Code step named Settings", [settings("n8n-nodes-base.code"), viaSettings]],
    ["a Settings step in raw mode", [settings("n8n-nodes-base.set", { mode: "raw", jsonOutput: "{}" }), viaSettings]],
  ])("does not offer it with %s", (_, nodes) => {
    expect(clean(...nodes)).not.toContain("genericCredentialType");
  });
});

describe("the name and tags Ziffr gave a download", () => {
  it("renames a file n8n named after the flow, so the file name carries neither either", () => {
    const raw = JSON.stringify({ name: "Weekly sales · Secret margin · Acme", id: "w1", nodes: [], connections: {} });
    const cleaned = cleanFlow(raw, { workspace: "Acme" }).text;
    expect(keptFileName(raw, cleaned)).toMatch(/^weekly-sales-[0-9a-f]{6}\.json$/);
    const long = JSON.stringify({ name: "x".repeat(128) });
    expect(keptFileName(long, long).length).toBeLessThanOrEqual(85);
    expect(keptFileName("{}", "{}")).toMatch(/^automation-[0-9a-f]{6}\.json$/);
  });

  // The note Connect n8n adds can be deleted, so nothing here has one.
  it("lists a name it cannot tell apart among what the creator must confirm", () => {
    const { text } = cleanFlow(JSON.stringify({ name: "Weekly sales · Secret margin · Other place", nodes: [], connections: {} }), { workspace: "Acme" });
    expect(ownValues([{ file: "a.json", text }]).map((v) => v.value)).toContain("Weekly sales · Secret margin · Other place");
  });

  it("are cut off again, so no Metric or Workspace name is published", () => {
    const flow = { name: "Google Sheets to Ziffr (values) · Secret margin +1 more · Acme", tags: [{ name: "Ziffr" }, { name: "Acme" }, { name: "Feed" }], nodes: [], connections: {} };
    const { text } = cleanFlow(JSON.stringify(flow), { workspace: "Acme" });
    expect((JSON.parse(text) as { name: string }).name).toBe("Google Sheets to Ziffr (values)");
    expect(text).not.toMatch(/Acme|Secret margin|"tags"/);
  });
});

it("takes a run of 32 or more hex digits out of a webhook path, as a download makes one", () => {
  const path = `ziffr-ask-${"0f".repeat(18)}`;
  const out = cleanFlow(JSON.stringify({ name: "A", nodes: [{ name: "Ziffr asks", type: "n8n-nodes-base.webhook", parameters: { path } }], connections: {} }));
  expect(out.text).not.toContain(path);
  expect(out.removed.join()).toContain("random webhook path");
});
