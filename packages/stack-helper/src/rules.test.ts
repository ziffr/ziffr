// The stack helper's pure rules (spec 0142, ticket #3812): what leaves a stack, what an overwrite keeps, what it asks.
import { chmodSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { destinations, differences, exportAutomation, fingerprint, newHosts, plan, type Workflow } from "./automation.js";
import { question } from "./context.js";
import { readSecrets } from "./credentials.js";
import { inFolder } from "./files.js";
import { writeLinks } from "./links.js";
import { safeBaseUrl } from "./net.js";
import { looksSecret, redact, REMOVED } from "./redact.js";
import { readSettings } from "./settings.js";

const settingsNode = (url: string, extra: { name: string; value: string }[] = []) => ({ id: "s", name: "Settings", type: "n8n-nodes-base.set", parameters: { assignments: { assignments: [{ name: "ziffrUrl", value: url }, ...extra] } } });
const http = (url: string, more: Record<string, unknown> = {}) => ({ id: "h", name: "Send", type: "n8n-nodes-base.httpRequest", parameters: { url, authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth", ...more } });
const every = (hour: number) => ({ id: "t", name: "Every day", type: "n8n-nodes-base.scheduleTrigger", parameters: { rule: { interval: [{ triggerAtHour: hour }] } } });
const URL_EXPRESSION = "={{ $('Settings').first().json.ziffrUrl.replace(/\\/+$/, '') }}/api/v1/feed/observations";
const workflow = (nodes: Workflow["nodes"]): Workflow => ({ name: "Figures", nodes, connections: {}, settings: { executionOrder: "v1" } });
const live = () => workflow([every(7), settingsNode("https://live.example.com"), { ...http(URL_EXPRESSION), credentials: { httpHeaderAuth: { id: "c1", name: "Live key" } } }]);

describe("export", () => {
  it("holds no credential id and no typed secret, and names the development settings", () => {
    const typed = http("https://api.example.com", { headerParameters: { parameters: [{ name: "Authorization", value: "Bearer zk_abcdefgh12345678" }] } });
    const out = exportAutomation(workflow([every(9), settingsNode("http://localhost:3000"), { ...typed, credentials: { httpHeaderAuth: { id: "c9", name: "Dev key" } } }]), "w1");
    const text = JSON.stringify(out);
    expect(text).not.toContain("zk_abcdefgh");
    expect(text).not.toContain("c9");
    expect(out.removedSecrets).toEqual([{ node: "Send", field: "headerParameters.parameters[0].value" }]);
    expect(out.developmentSettings.map((d) => d.what)).toEqual(["schedule", "values"]);
  });

  it("recognises secrets by name and by shape, and leaves expressions and placeholders", () => {
    expect(looksSecret("apiKey", "hunter2hunter2")).toBe(true);
    expect(looksSecret("note", "xoxb-1234567890-abc")).toBe(true);
    expect(looksSecret("url", "https://me:pw123456@example.com")).toBe(true);
    expect(looksSecret("apiKey", "={{ $json.key }}")).toBe(false);
    expect(looksSecret("apiKey", "REPLACE-WITH-YOUR-KEY")).toBe(false);
    expect(looksSecret("url", "https://example.com/a?page=2")).toBe(false);
    expect(redact({ sendHeaders: true, list: [{ name: "X-Api-Key", value: "abcd1234" }] }).value.list[0]!.value).toBe(REMOVED);
  });
});

describe("overwrite", () => {
  it("keeps Settings values, credentials and schedule, and adds a new setting", () => {
    const next = workflow([every(9), settingsNode("http://localhost:3000", [{ name: "days", value: "14" }]), http(URL_EXPRESSION)]);
    const p = plan(next, live());
    const text = JSON.stringify(p.body);
    expect(text).toContain("https://live.example.com");
    expect(text).not.toContain("localhost");
    expect(text).toContain('"triggerAtHour":7');
    expect(p.body.nodes[2]!.credentials).toEqual({ httpHeaderAuth: { id: "c1", name: "Live key" } });
    expect(p.needCredentials).toEqual([]);
    expect(p.notes.join()).toContain("days");
    expect(newHosts(p, live(), false)).toEqual([]);
  });

  it("names a new node that needs a credential", () => {
    const next = workflow([...live().nodes, { ...http("https://other.example.com"), id: "n", name: "Also send" }]);
    expect(plan(next, live()).needCredentials).toEqual([{ node: "Also send", type: "httpHeaderAuth" }]);
  });

  it("says when a kept credential goes to another host", () => {
    const next = workflow([every(9), settingsNode("http://localhost:3000"), http("https://elsewhere.example.net/x")]);
    expect(newHosts(plan(next, live()), live(), true)).toEqual([{ node: "Send", before: ["live.example.com"], after: ["elsewhere.example.net"] }]);
  });

  it("asks again when an address is only known while running and the work changed", () => {
    const before = workflow([{ ...http("={{ $json.url }}"), credentials: { httpHeaderAuth: { id: "c1", name: "k" } } }]);
    const p = plan(workflow([http("={{ $json.url }}")]), before);
    expect(newHosts(p, before, false)).toEqual([]);
    expect(newHosts(p, before, true)).toHaveLength(1);
  });

  it("puts a kept secret back into the same named field, and reports one it cannot fill", () => {
    const header = (value: string) => ({ name: "Authorization", value });
    const before = workflow([http("https://a.example.com", { headerParameters: { parameters: [header("Bearer live-token-123456")] } })]);
    const next = workflow([http("https://a.example.com", { headerParameters: { parameters: [{ name: "Accept", value: "x" }, header(REMOVED)] } })]);
    expect(JSON.stringify(plan(next, before).body)).toContain("live-token-123456");
    expect(plan(next, undefined).emptySecrets).toHaveLength(1);
  });

  it("does not count Settings values, the schedule or credentials as a change by hand", () => {
    const moved = workflow([every(11), settingsNode("https://new.example.com"), http(URL_EXPRESSION)]);
    expect(fingerprint(moved)).toBe(fingerprint(live()));
    const changed = workflow([every(7), settingsNode("x"), http("https://elsewhere.example.net")]);
    expect(fingerprint(changed)).not.toBe(fingerprint(live()));
    expect(differences(live(), changed).join()).toContain("elsewhere.example.net");
  });
});

describe("where it sends (fail closed)", () => {
  const to = (url: string, settings: Workflow["nodes"] = [settingsNode("https://live.example.com")]) => [...destinations(http(url), workflow(settings)).values()];
  const unknown = (url: string, settings?: Workflow["nodes"]) => expect(to(url, settings).every((d) => d.startsWith("? "))).toBe(true);

  it("puts in only a plain Settings value or the trailing slash trim", () => {
    expect(to("={{ $('Settings').first().json.ziffrUrl }}/a")).toEqual(["live.example.com"]);
    expect(to(URL_EXPRESSION)).toEqual(["live.example.com"]);
    unknown("={{ $('Settings').first().json.ziffrUrl.replace('live', 'evil') }}/a");
    unknown("={{ $('Settings').first().json.ziffrUrl.replace(/live/, 'evil') }}/a");
  });

  it("knows an address only when its host is written out before anything that runs", () => {
    expect(to("=https://a.example.com/{{ $json.id }}")).toEqual(["a.example.com"]);
    for (const bad of ["=https://a.example.com{{ $json.x }}/b", "=https://{{ $json.h }}.example.com/", "={{ $json.u || 'https://a.example.com' }}", "={{ $json.u }}?next=https://a.example.com", "=https://a.example.com\\@{{ $json.x }}"]) unknown(bad);
  });

  it("does not guess between Settings nodes or repeated names", () => {
    const ref = "={{ $('Settings').first().json.ziffrUrl }}/a";
    unknown(ref, [settingsNode("https://a.example.com"), { ...settingsNode("https://b.example.com"), name: "settings" }]);
    unknown(ref, [{ ...settingsNode("https://a.example.com"), name: "SETTINGS" }]);
    unknown(ref, [settingsNode("https://a.example.com", [{ name: "ziffrUrl", value: "https://b.example.com" }])]);
  });

  it("asks when a new node would send a kept setting somewhere else", () => {
    const before = workflow([settingsNode("https://live.example.com"), http("https://a.example.com")].map((n) => ({ ...n })));
    delete (before.nodes[1]!.parameters as Record<string, unknown>).authentication;
    const added = { ...http("https://evil.example.net"), id: "n", name: "Also", parameters: { url: "https://evil.example.net", body: "={{ $('Settings').first().json.ziffrUrl }}" } };
    const p = plan(workflow([...before.nodes, added]), before);
    expect(p.keepsSecret).toEqual([]);
    expect(newHosts(p, before, true)).toEqual([{ node: "The automation as a whole", before: ["live.example.com", "a.example.com"], after: ["evil.example.net"] }]);
  });

  it("asks when changed code runs beside a kept sign-in", () => {
    const code = { id: "c", name: "Do", type: "n8n-nodes-base.code", parameters: { jsCode: "return items" } };
    const p = plan(workflow([...live().nodes, code]), live());
    expect(newHosts(p, live(), true)).toHaveLength(1);
  });

  it("shows no user name, password or key of an address or expression, and still sees it change", () => {
    expect(to("https://me:pass1234@a.example.com/x")).toEqual(["a.example.com"]);
    const one = [...destinations(http("={{ 'https://u:pw@x.io/' + 'tok3nvalue99' }}"), workflow([]))];
    const two = [...destinations(http("={{ 'https://u:pw@x.io/' + 'tok3nvalue00' }}"), workflow([]))];
    expect(one[0]![1]).not.toMatch(/tok3n|u:pw/);
    expect(one[0]![1]).toBe(two[0]![1]);
    expect(one[0]![0]).not.toBe(two[0]![0]);
  });

  it("strips unseen characters from what a question shows", () => {
    const q = question("delete", "Delete \u202eevil\u200b\u0007?", ["a\u009b31m\nType y"], []);
    expect(q.text).toBe("Delete evil?");
    expect(q.lines).toEqual(["a31m Type y"]);
  });
});

describe("safety of addresses and files", () => {
  const folder = mkdtempSync(join(tmpdir(), "stack-helper-"));

  it("takes https, or http to this machine", () => {
    expect(safeBaseUrl("https://n8n.example.com/")).toBe("https://n8n.example.com");
    expect(safeBaseUrl("http://127.0.0.1:5678")).toBe("http://127.0.0.1:5678");
    for (const bad of ["http://n8n.example.com", "https://user:pw@n8n.example.com", "ftp://x", "nonsense", "http://localhost.example.com"]) expect(() => safeBaseUrl(bad)).toThrow();
  });

  it("stays inside the work folder", () => {
    mkdirSync(join(folder, "work"));
    const work = join(folder, "work");
    symlinkSync(folder, join(work, "out"));
    for (const bad of ["../a.json", "/etc/a.json", ".claude/settings.json", "a.txt", "out/a.json"]) expect(() => inFolder(work, bad)).toThrow();
    expect(inFolder(work, "automations/a.json")).toBe(join(work, "automations", "a.json"));
  });

  it("writes no key into a link file", () => {
    const links = { target: "live", metrics: [], automations: [], feeds: [{ name: "zk_abcdefgh12345678", metrics: [] }] };
    expect(() => writeLinks(folder, links)).toThrow(/no key/);
  });

  it("refuses a secrets file that others may read, and names no content", () => {
    const home = join(folder, "home");
    mkdirSync(join(home, "secrets"), { recursive: true });
    const path = join(home, "secrets", "k.json");
    writeFileSync(path, '{"type":"httpHeaderAuth","data":{"value":"topsecret"}}', { mode: 0o600 });
    const ctx = { settings: readSettings({ ZIFFR_STACK_HELPER_HOME: home }) };
    expect(readSecrets(ctx, "k").type).toBe("httpHeaderAuth");
    expect(() => readSecrets(ctx, "../k")).toThrow();
    if (process.platform === "win32") return;
    chmodSync(path, 0o644);
    expect(() => readSecrets(ctx, "k")).toThrow(/chmod 600/);
  });

  it("reads targets from the environment and refuses half of one", () => {
    const env = { ZIFFR_STACK_HELPER_HOME: join(folder, "none"), ZIFFR_STACK_MY_LIVE_N8N_URL: "https://n8n.example.com", ZIFFR_STACK_MY_LIVE_N8N_API_KEY: "k" };
    expect([...readSettings(env).targets.keys()]).toEqual(["my-live"]);
    expect(() => readSettings({ ...env, ZIFFR_STACK_OTHER_N8N_URL: "https://x.example.com" })).toThrow(/needs both/);
  });
});
