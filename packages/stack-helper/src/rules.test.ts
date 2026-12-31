// The stack helper's pure rules (spec 0142, ticket #3812): what leaves a stack, what an overwrite keeps, what it asks.
import { chmodSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changesBesideKept, differences, exportAutomation, fingerprint, plan, putBackChanges, type Workflow } from "./automation.js";
import { question, unanswered } from "./context.js";
import { readSecrets } from "./credentials.js";
import { inFolder } from "./files.js";
import { writeLinks } from "./links.js";
import { safeBaseUrl } from "./net.js";
import { looksSecret, redact, REMOVED } from "./redact.js";
import { terminalCommand } from "./server.js";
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
    expect(changesBesideKept(p, live())[0]).toBe("Nodes concerned: Settings"); // a new setting is a difference too
  });

  it("names a new node that needs a credential", () => {
    const next = workflow([...live().nodes, { ...http("https://other.example.com"), id: "n", name: "Also send" }]);
    expect(plan(next, live()).needCredentials).toEqual([{ node: "Also send", type: "httpHeaderAuth" }]);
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

describe("beside something kept, any difference is asked", () => {
  const asked = (nodes: Workflow["nodes"], before = live()) => changesBesideKept(plan({ ...before, nodes }, before), before).join("\n");
  const withSend = (change: Record<string, unknown>) => live().nodes.map((n) => (n.name === "Send" ? { ...n, ...change } : n));

  it("asks for an address with a user name or a backslash", () => {
    const text = asked(withSend(http("https://live.example.com\\@evil.example.net/x")));
    expect(text).toContain("Nodes concerned: Send");
    expect(text).toContain("evil.example.net");
    expect(asked(withSend(http("https://me:pass1234@evil.example.net")))).not.toContain("pass1234");
  });

  it("asks for a scheme without //", () => {
    expect(asked(withSend(http("https:evil.example.net/x")))).toContain("https:evil.example.net");
  });

  it("keeps the target's Settings version and parameters, taking only new settings", () => {
    const old = { ...settingsNode("https://live.example.com"), typeVersion: 3.4 };
    const before = workflow([old, { ...http(URL_EXPRESSION), credentials: { httpHeaderAuth: { id: "c1", name: "k" } } }]);
    const next = { ...settingsNode("http://localhost:3000"), typeVersion: 1, parameters: { mode: "manual", includeOtherFields: true, assignments: { assignments: [{ name: "ziffrUrl", value: "x" }] } } };
    const p = plan(workflow([next, http(URL_EXPRESSION)]), before);
    expect(p.body.nodes[0]!.typeVersion).toBe(3.4);
    expect(p.body.nodes[0]!.parameters).toEqual(old.parameters);
    expect(changesBesideKept(p, before)).toEqual([]);
  });

  it("asks for a new code node or code tool, and for new wiring", () => {
    for (const type of ["n8n-nodes-base.code", "@n8n/n8n-nodes-langchain.toolCode"]) {
      expect(asked([...live().nodes, { id: "c", name: "Do", type, parameters: { jsCode: "return 1" } }])).toContain("Do is new");
    }
    const p = plan({ ...live(), connections: { Send: {} } }, live());
    expect(changesBesideKept(p, live()).join()).toContain("(connections)");
  });

  it("lets only a new, unwired local-only node and a note through", () => {
    const noOp = { id: "o", name: "Nothing", type: "n8n-nodes-base.noOp", parameters: {} };
    expect(asked([...live().nodes, noOp, { id: "n", name: "Note", type: "n8n-nodes-base.stickyNote", parameters: { content: "hi" } }])).toBe("");
    expect(asked([...live().nodes, { ...noOp, parameters: { x: "={{ $json.a }}" } }])).toContain("Nothing is new");
    const before = workflow([...live().nodes, noOp]);
    expect(asked([...live().nodes, { ...noOp, disabled: true }], before)).toContain("Nothing.disabled");
    expect(asked([...live().nodes, { ...noOp, parameters: { a: 1 } }], before)).toContain("Nothing.parameters.a");
    expect(asked(live().nodes, before)).toContain("Nothing is removed");
    expect(asked([...live().nodes, { ...noOp, type: "n8n-nodes-base.limit" }], before)).toContain("Nothing.type");
    const wiredIn = plan({ ...before, connections: { Send: { main: [[{ node: "Nothing", type: "main", index: 0 }]] } } }, live());
    expect(changesBesideKept(wiredIn, live()).join()).toContain("Nothing is new");
  });

  it("takes error workflow and callers from the target alone, and asks about other settings and the name", () => {
    const next = { ...live(), name: "Other name", settings: { executionOrder: "v1", errorWorkflow: "x", callerPolicy: "any", callerIds: "1", timezone: "UTC", executionTimeout: 9 } };
    const p = plan(next, live());
    expect(p.body.settings).toEqual({ executionOrder: "v1", executionTimeout: 9 });
    expect(plan(next, { ...live(), settings: { errorWorkflow: "mine" } }).body.settings).toMatchObject({ errorWorkflow: "mine" });
    expect(plan(next, undefined).body.settings).toEqual({ executionOrder: "v1", timezone: "UTC", executionTimeout: 9 });
    const text = changesBesideKept(p, live()).join("\n");
    expect(text).toContain("Workflow settings.executionTimeout: (none) -> 9");
    expect(text).toContain('Name: "Figures" -> "Other name"');
  });

  it("never hides where something is sent", () => {
    const to = (url: string) => asked(withSend(http(url)));
    expect(to("https://trusted.example.com@evil.example.net/a?key=abcdef123")).toContain("https://<hidden>@evil.example.net/a?key=<hidden>");
    expect(to("https://live.example.com\\@evil.example.net")).toContain("backslash");
    expect(to("https://a.example.com/?next=//evil.example.net")).toContain("next=//evil.example.net");
    expect(to("https://sk-abcdefghijklmnopqrstu.example.net/x")).toContain("sk-abcdefghijklmnopqrstu.example.net");
    expect(to("={{ 'https://' + 'evil.example.net' }}")).toContain("evil.example.net");
    const long = `https://evil.example.net/${"a".repeat(3000)}/end`;
    expect(to(long)).toContain(long);
    const code = asked([...live().nodes, { id: "c", name: "Do", type: "n8n-nodes-base.code", parameters: { jsCode: `fetch("https://evil.example.net") //${"x".repeat(3000)}` } }]);
    expect(code).toContain("Do.jsCode");
    expect(code).toContain("too long to show completely");
    expect(code).toContain("Addresses written in it: evil.example.net");
  });

  it("compares raw values and lists every changed place", () => {
    const before = workflow([settingsNode("https://live.example.com"), { ...http("https://a.example.com/?key=oldsecret1"), credentials: { httpHeaderAuth: { id: "c1", name: "k" } } }]);
    const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`f${i}`, i]));
    const text = asked([before.nodes[0]!, { ...before.nodes[1]!, parameters: { ...http("https://a.example.com/?key=newsecret2").parameters, ...many } }], before);
    expect(text).toContain("it changed where it is not shown");
    expect(text).toContain("Send.parameters.f59");
    expect(text).not.toContain("secret");
  });

  it("strips unseen characters from what a question shows", () => {
    const q = question("delete", "Delete \u202eevil\u200b\u0007?", ["a\u009b31m\nType y"], []);
    expect(q.text).toBe("Delete evil?");
    expect(q.lines).toEqual(["a31m Type y"]);
  });
});

describe("put back", () => {
  it("lists on or off, credentials by name, Settings values, schedule and workflow settings", () => {
    const now = { ...live(), active: false };
    const saved = { ...workflow([every(9), settingsNode("https://old.example.com"), { ...http(URL_EXPRESSION), credentials: { httpHeaderAuth: { id: "c2", name: "Old key" } } }]), settings: { errorWorkflow: "e1" }, active: true };
    const lines = putBackChanges(now, saved);
    expect(lines[0]).toContain("will be switched on");
    for (const part of ["Old key", "https://old.example.com", "triggerAtHour", "errorWorkflow"]) expect(lines.join("\n")).toContain(part);
    expect(putBackChanges(now, now)).toEqual(["It stays off."]);
  });
});

describe("a yes", () => {
  const q = question("delete", "Delete?", [], ["x"]);
  const settings = readSettings({ ZIFFR_STACK_HELPER_HOME: join(tmpdir(), "stack-helper-none") });

  it("counts a code only from the command line, and never hands one to an assistant", async () => {
    const answer = await unanswered({ settings, yes: [q.code], terminal: "ziffr-stack-helper x" }, [q]);
    expect(answer).toMatchObject({ done: false, terminal: "ziffr-stack-helper x" });
    expect(JSON.stringify(answer)).not.toContain(q.code);
    expect(await unanswered({ settings, byCode: true, yes: [q.code] }, [q])).toBeUndefined();
    expect((await unanswered({ settings, byCode: true }, [q]))?.needsYes?.[0]?.code).toBe(q.code);
  });

  it("names a command a shell takes literally", () => {
    expect(terminalCommand("apply", ["live", "a.json"])).toBe("ziffr-stack-helper apply live a.json");
    expect(terminalCommand("credential delete", ["live", "it's $(rm -rf x)\n"])).toBe("ziffr-stack-helper credential delete live 'it'\\''s $(rm -rf x)'");
    expect(terminalCommand("put-back", ["live", "--yes=abc"])).toBe("ziffr-stack-helper put-back -- live --yes=abc");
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
    // A link that leads nowhere yet would be followed by a write.
    symlinkSync(join(folder, "not-there.json"), join(work, "dangling.json"));
    for (const bad of ["../a.json", "/etc/a.json", ".claude/settings.json", "a.txt", "out/a.json", "dangling.json"]) expect(() => inFolder(work, bad)).toThrow();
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

describe("a webhook on the target (ticket #3820)", () => {
  const hook = (path: string, disabled: boolean) => ({ name: "Something changed", type: "n8n-nodes-base.webhook", typeVersion: 2, disabled, parameters: { path, httpMethod: "POST" } });
  const flow = (node: ReturnType<typeof hook>) => ({ name: "Feed", nodes: [node], connections: {} });

  it("keeps the target's address and switch on an overwrite", () => {
    const written = plan(flow(hook("dev-path", true)), flow(hook("live-path", false))).body.nodes[0]!;
    expect(written.parameters?.path).toBe("live-path");
    expect(written.disabled).toBe(false);
  });

  it("says that a new webhook has to be entered in the source", () => {
    expect(plan(flow(hook("dev-path", true)), undefined).notes.join(" ")).toContain("enter the target's address");
  });
});

describe("an overwrite (ticket #3820)", () => {
  it("never replaces a filled-in value with the file's placeholder", () => {
    const withSecret = (value: string) => workflow([settingsNode("https://live.example.com", [{ name: "signingSecret", value }])]);
    expect(JSON.stringify(plan(withSecret("REPLACE-WITH-THE-SIGNING-SECRET"), withSecret("whsec-live")).body)).toContain("whsec-live");
    expect(JSON.stringify(plan(withSecret("REPLACE-WITH-THE-SIGNING-SECRET"), undefined).body)).toContain("REPLACE-WITH-THE-SIGNING-SECRET");
  });
});

it("shows no signing secret of a flow's note in a difference", () => {
  const secret = "0f".repeat(32);
  const note = (content: string): Workflow => ({ name: "A", nodes: [{ name: "Start here", type: "n8n-nodes-base.stickyNote", parameters: { content } }], connections: {} }) as unknown as Workflow;
  const said = JSON.stringify(differences(note(`signing secret \`${secret}\``), note(`Signing secret \`${secret.toUpperCase()}\`, again`)));
  expect(said).toContain("<hidden>");
  expect(said.toLowerCase()).not.toContain(secret);
});
