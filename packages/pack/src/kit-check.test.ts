// The kit check of a Starter Kit (spec 0005): what passes, and that secrets, real addresses and credentials do not.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkKit, KIT_LIMITS, type KitCheck } from "./kit-check.js";
import { run } from "./run.js";

const pack = JSON.stringify({
  format: "ziffr.pack/1",
  id: "acme/agency-kpis",
  name: "Agency numbers",
  version: "1.0.0",
  summary: "The numbers of an agency.",
  author: { name: "Acme Partners" },
  license: "MIT",
  contents: { metrics: [{ key: "revenue", metric: { format: "ziffr.metric/1", name: "Revenue", period: "month", aggregation: "sum", polarity: "higher" } }] },
});
const demo = JSON.stringify({ format: "ziffr.demo/1", metrics: [{ id: "revenue", from: 10_000, to: 25_000, periods: 12, targets: [{ at: 11, value: 24_000 }], points: [{ at: 3, note: "A large project ended." }] }] });
const flow = (node: object, extra: object = {}) => JSON.stringify({ nodes: [{ name: "Ask", type: "n8n-nodes-base.httpRequest", ...node }], connections: {}, ...extra });
const good = { "pack.json": pack, "demo.json": demo, "guide.md": "Write to anna@example.com.", "flows/sales.json": flow({ parameters: { url: "https://api.hubapi.com/crm/v3/objects/deals", token: "={{ $env.TOKEN }}", headers: [{ name: "Authorization", value: "Bearer zk_your_feed_key" }] }, id: "2b1f0a44-0912-4853-9a3e-0012345678ab" }) };

const said = (res: KitCheck) => (res.ok ? "" : res.problems.map((p) => `${p.file} ${p.path} ${p.message}`).join("\n"));

describe("the kit check", () => {
  it("passes a sound kit", () => {
    const res = checkKit(good);
    expect(said(res)).toBe("");
    expect(res.ok && res.flows).toEqual(["flows/sales.json"]);
  });

  it("takes the placeholder of Ziffr's own automation templates as no address of one's own", () => {
    const url = "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS/api/v1/values";
    expect(said(checkKit({ ...good, "flows/a.json": flow({ parameters: { url } }) }))).not.toContain("Ziffr address written");
    const template = readFileSync(new URL("../../../docs/automations/hubspot-feed.json", import.meta.url), "utf8");
    expect(said(checkKit({ ...good, "flows/a.json": template }))).not.toContain("Ziffr address written");
  });

  // The secrets are put together here, so that no scanner takes this file for a leak.
  it.each([
    ["guide.md", `Our key is ghp_${"a1".repeat(18)}`, "GitHub or GitLab token"],
    ["guide.md", "Ask bob@acme-consulting.de", "real email address"],
    ["guide.md", "See https://portal.acme-consulting.de/kit", "real web address"],
    ["guide.md", "Call +49 89 1234567", "phone number"],
    ["guide.md", "Visit us at Leopoldstraße 12", "street address"],
    ["guide.md", "Our server is 10.1.2.3", "IP address"],
    ["flows/a.json", flow({ credentials: { hubspotApi: { id: "1", name: "Ours" } } }), "names a credential"],
    ["flows/a.json", flow({ parameters: { apiKey: "abc" } }), "credential written into it"],
    ["flows/a.json", flow({ parameters: { headers: [{ name: "Authorization", value: "Bearer abcdefgh" }] } }), "credential written into it"],
    ["flows/a.json", flow({ parameters: { jsCode: `const apiKey = "${"q7".repeat(8)}";` } }), "password or key"],
    ["flows/a.json", flow({ parameters: { url: "https://user:pw@api.vendor.com/x" } }), "user name or password"],
    ["flows/a.json", flow({ parameters: { url: "https://acme.app.n8n.cloud/webhook/abc" } }), "webhook address"],
    ["flows/a.json", flow({ parameters: { url: "http://crm.internal/x" } }), "private machine"],
    ["flows/a.json", flow({}, { pinData: { Ask: [{ json: {} }] } }), "pinned data"],
    ["flows/a.json", "{}", "not an n8n workflow"],
    ["flows/a.json", flow({}, { tags: [{ name: "Acme" }] }), "has tags"],
    ["flows/a.json", flow({}, { name: "Google Sheets to Ziffr (values) · Secret margin · Acme" }), "Metric or Workspace name"],
    ["notes.txt", "hello", "not a file of a kit"],
  ])("refuses %s: %s", (file, text, why) => {
    const res = checkKit({ ...good, [file]: text });
    expect(said(res)).toContain(why);
  });

  // Data in the path, query or fragment of an address counts too, also percent-encoded and on reserved or templated hosts.
  it.each([
    ["https://api.hubapi.com/u/bob@acme-consulting.de", "real email address"],
    ["https://api.hubapi.com/x?mail=bob%40acme-consulting.de", "real email address"],
    ["https://api.example.com/x#bob@acme-consulting.de", "real email address"],
    ["https://{{ $env.HOST }}/x?to=bob@acme-consulting.de", "real email address"],
    ["https://example.com/call?tel=%2B49%2089%201234567", "phone number"],
    ["https://api.hubapi.com/x?account=DE89370400440532013000", "bank account"],
    ["https://api.hubapi.com/find?street=Leopoldstra%C3%9Fe%2012", "street address"],
    ["https://api.hubapi.com/find?q=Leopoldstra%C3%9Fe+12", "street address"],
  ])("finds what a web address carries: %s", (url, why) => {
    expect(refused({ url })).toContain(why);
  });

  it.each(["https://api.hubapi.com/crm/v3/objects/deals?limit=100&after=12345678", "https://api.example.com/2026-10-01/users/anna@example.com", "https://bob.example.com/x?bad=%E0%A4%"])("takes a clean address: %s", (url) => {
    expect(refused({ url })).toBe("");
  });

  const enc = encodeURIComponent;
  const hook = "https://hooks.slack.com/services/T00000000/B00000000/abcdefgh";
  it.each([
    ["a key in a fragment", "https://api.example.com/cb#access_" + "token=" + "abcdefgh".repeat(2), "a key in it"],
    ["a standalone encoded webhook", enc(hook), "webhook address"],
    ["an encoded webhook in a form body", `payload=1&url=${enc(hook)}`, "webhook address"],
    ["an encoded webhook after a filled-in host", `https://{{ $json.host }}/x ${enc(hook)}`, "webhook address"],
    ["an encoded address with a password", enc("https://anna:pw@api.example.com/x"), "user name or password"],
    ["an encoded email of its own", enc("anna@firm.de"), "email address"],
    ["an encoded webhook", `https://api.example.com/x?next=${enc(hook)}`, "webhook address"],
    ["a doubly encoded webhook", `https://api.example.com/x?next=${enc(enc(hook))}`, "webhook address"],
    ["a webhook nested unencoded", `https://api.example.com/x?next=${hook}`, "webhook address"],
    ["a webhook nested twice", `https://api.example.com/x?a=${enc(`https://b.example.com/y?c=${enc(hook)}`)}`, "webhook address"],
    ["a nested address with a password", `https://api.example.com/x?next=${enc("https://ann:pw@bob.example.com/")}`, "user name or password"],
    ["an encoded authorization header", `https://api.example.com/x?h=${enc("Bearer abcdefgh12345678abcd")}`, "authorization header"],
    ["a doubly encoded email", `https://api.example.com/x?to=${enc(enc("anna@firm.de"))}`, "email address"],
  ])("finds %s in an address", (_, url, what) => {
    expect(said(checkKit({ ...good, "flows/a.json": flow({ parameters: { url } }) }))).toContain(what);
  });

  it("does not repeat what it found", () => {
    const secret = `ghp_${"z9".repeat(18)}`;
    expect(said(checkKit({ ...good, "guide.md": secret }))).not.toContain(secret);
  });

  const refused = (parameters: object) => said(checkKit({ ...good, "flows/a.json": flow({ parameters }) }));

  it.each(['={{ "hunter2hunter" }}', "={{ $env.A }}hunter2{{ $env.B }}", "={{ $env.A + 'hunter2' }}", "={{ $env.A || 'hunter2' }}", "<hunter2>", "${'hunter2'}"])("takes no literal in a credential field: %s", (token) => {
    expect(refused({ token })).toContain("credential written into it");
  });

  it.each(["={{ $env.TOKEN }}", "=Bearer {{ $json.access_token }}", "={{ $('Sign in').first().json[\"token\"] }}", "<your token>", "${TOKEN}"])("takes a pure reference: %s", (token) => {
    expect(refused({ token })).toBe("");
  });

  it("checks every value below a secret-named field", () => {
    expect(refused({ password: 12345678 })).toContain("credential written into it");
    expect(refused({ secret: { deeper: ["hunter2"] } })).toContain("credential written into it");
    expect(refused({ fields: [{ name: "api_key", value: [42] }] })).toContain("credential written into it");
  });

  it("prints no refused name, unsafe file name or control character", () => {
    const secret = `ghp_${"z9".repeat(18)}`;
    const res = checkKit({
      ...good,
      "flows/a.json": flow({ parameters: { [secret]: "x", "bob@acme-consulting.de": "y", "a\u001b[2J": secret } }),
      [`${secret}.txt`]: "x",
      "x\u001b\u202e.txt": "x",
      "demo.json": JSON.stringify({ format: "ziffr.demo/1", metrics: [], [secret]: 1 }),
    });
    const text = said(res);
    expect(text).toContain("(hidden)");
    for (const bad of [secret, "bob@", "\u001b", "\u202e"]) expect(text).not.toContain(bad);
  });

  it.each(["https://ptb.discord.com/api/webhooks/1/abc", "https://HOOKS.slack.com.:443/services/x", "https://n8n.acme.de:5678/n8n/webhook/abc", "https://acme.de/a/b/webhook-test/abc"])("knows a webhook address: %s", (url) => {
    expect(refused({ url })).toContain("webhook address");
  });

  it.each([
    "https://ziffr.acme.dev/api/v1/values",
    "https://a.ziffr.net:x@ziffr.acme.dev/api/v1/values",
    "https://ziffr.acme.dev\\@a.ziffr.net/api/v1/values",
  ])("reads the host an address really calls: %s", (url) => {
    expect(refused({ url })).toContain("Ziffr address written into it");
  });

  it.each([
    { name: "ziffrUrl", value: "https://ziffr.acme.dev" },
    { value: "https://ziffr.acme.dev", type: "string", name: "ziffrUrl" },
    { name: "ziffrUrl", value: "https://a.ziffr.net:x@ziffr.acme.dev" },
    { stringValue: "=https://ziffr.acme.dev", name: "ziffrBaseUrl" },
  ])("refuses a Ziffr address left in a setting, whatever the field order: %o", (pair) => {
    expect(refused({ assignments: { assignments: [pair] } })).toContain("Ziffr address written into it");
  });

  it.each(["=https://ziffr.acme.dev{{ '' }}", "=https://ziffr.acme.dev:{{ 443 }}", "=https://a.ziffr.net{{ '.acme.dev' }}", "ziffr.acme.dev", "ziffr.acme.dev:443", "={{ 'https://ziffr.acme.dev' }}", "={{ 'ziffr.acme' + '.dev' }}", "=https://{{ $json.part }}.acme.dev", "={{ $json.empty }}ziffr.acme.dev", "={{ 'ziffr.acme\u2028.dev' }}", "{{".repeat(20_000)])("refuses a setting that still names another host: %s", (value) => {
    expect(refused({ assignments: { assignments: [{ name: "ziffrUrl", value }] } })).toContain("Ziffr address written into it");
  });

  it.each(["", "<fill in ziffrUrl>", "https://<your-ziffr>", "=https://{{ $env.CRM_HOST }}", "={{ $json.address }}", "app.ziffr.net", "=https://app.ziffr.net/{{ $json.path }}"])("takes a setting that names no other host: %s", (value) => {
    expect(refused({ assignments: { assignments: [{ name: "ziffrUrl", value }] } })).not.toContain("Ziffr address");
  });

  it.each(["https://ziffr.acme.dev/ap\ti/v1/values", "https://ziffr.acme.dev/%61pi/v1/values", "https:/ziffr.acme.dev/api/v1/values", "https:ziffr.acme.dev/api/v1/values", "https:\\/\\/ziffr.acme.dev\\/api\\/v1\\/values", "https://ziffr.acme.dev//api//%761/values"])("finds an API call however it is spelled: %s", (url) => {
    expect(refused({ url })).toContain("Ziffr address written into it");
  });

  it("reads an address setting inside a Set node's JSON", () => {
    expect(refused({ jsonOutput: JSON.stringify({ ziffrUrl: "https://ziffr.acme.dev" }) })).toContain("Ziffr address written into it");
  });

  it("reads an address setting in JSON that does not parse", () => {
    expect(refused({ jsonOutput: '={ "n": {{ $json.n }}, "ziffrUrl": "https://ziffr.acme.dev" }' })).toContain("Ziffr address written into it");
  });

  it.each(['={ "n": {{ $json.n }}, "ziffrUrl": https://ziffr.acme.dev }', '={ "n": {{ $json.n }}, "ziffr\\u0055rl": "https://ziffr.acme.dev" }'])("refuses an address it cannot read in such JSON: %s", (jsonOutput) => {
    expect(refused({ jsonOutput })).toContain("Ziffr address written into it");
  });

  it("finds an IP address at the end of a sentence", () => {
    expect(said(checkKit({ ...good, "guide.md": "Our server is 10.1.2.3." }))).toContain("IP address");
  });

  it("stays quick on the largest hostile files", { timeout: 30_000 }, () => {
    const start = Date.now();
    for (const part of ["http://a/%C3%9F+", "eyJ-", "eyJ", "Aa", "A-", "1 Aaaa ", "a.", "a@"]) {
      const fill = (bytes: number) => part.repeat(Math.floor(bytes / part.length));
      checkKit({ ...good, "guide.md": fill(KIT_LIMITS.textBytes), "flows/a.json": flow({ notes: fill(KIT_LIMITS.flowBytes - 200) }) });
    }
    expect(Date.now() - start).toBeLessThan(10_000);
  });

  it("holds the Starter Kit and demo.json to their checks", () => {
    expect(said(checkKit({ "guide.md": "x" }))).toContain("is missing");
    const bad = JSON.stringify({ format: "ziffr.demo/1", metrics: [{ id: "profit", values: [1], targets: [{ at: 5, value: 1 }], date: "2026-01-01" }] });
    expect(said(checkKit({ ...good, "demo.json": bad }))).toContain("is not a field here");
    const wrong = JSON.stringify({ format: "ziffr.demo/1", metrics: [{ id: "profit", values: [1], targets: [{ at: 5, value: 1 }] }] });
    const text = said(checkKit({ ...good, "demo.json": wrong }));
    expect(text).toContain("not a Metric Catalog entry");
    expect(text).toContain("past the last period");
  });

  it("runs on a folder, without opening what is no part of a kit", () => {
    const folder = mkdtempSync(join(tmpdir(), "kit-"));
    mkdirSync(join(folder, "flows"));
    for (const [name, text] of Object.entries(good)) writeFileSync(join(folder, name), text);
    expect(run(["check-kit", folder])).toMatchObject({ code: 0 });
    symlinkSync("/etc/hosts", join(folder, "flows", "link.json"));
    const res = run(["check-kit", folder]);
    expect(res.code).toBe(1);
    expect(res.out.join()).toContain("It was not read");
  });
});

describe("a name Ziffr may have added to", () => {
  it("is warned about, not refused", () => {
    const res = checkKit({ ...good, "flows/a.json": flow({}, { name: "Mine · Secret margin", tags: [] }) });
    expect(res.ok && res.warnings?.map((w) => w.file)).toEqual(["flows/a.json"]);
  });

  it("prints the separator it speaks of", () => {
    const named = { ...good, "flows/a.json": flow({}, { name: "Mine · Secret margin", tags: [] }) };
    const warned = checkKit(named);
    expect(warned.ok && warned.warnings?.[0].message).toContain("“ · ”");
    const refused = checkKit({ ...good, "flows/a.json": flow({ parameters: { content: "## Start here\nZiffr filled in its address" } }, { name: "Mine · Sales · Acme", tags: [] }) });
    expect(said(refused)).toContain("remove the first “ · ”");
  });
});

describe("the Ziffr address still to be filled in", () => {
  const sent = (url: string) => said(checkKit({ ...good, "flows/sales.json": flow({ parameters: { url } }) }));

  it.each(["https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS/api/v1/values", "https://replace-with-your-ziffr-address", "HTTPS://Replace-With-Your-Ziffr-Address?limit=1"])("is taken in a flow: %s", (url) => {
    expect(sent(url)).toBe("");
  });

  it.each([
    "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS-x/api",
    "https://x-REPLACE-WITH-YOUR-ZIFFR-ADDRESS/api",
    "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS.local/api",
    "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS./api",
    "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS:3000/api",
    "http://REPLACE-WITH-YOUR-ZIFFR-ADDRESS/api",
    "https://REPLACE-WITH-YOUR-N8N-ADDRESS/api",
    "https://ziffr/api",
    "https://api.hubapi.com/x?to=https://ziffr-box/api",
  ])("lets nothing like it pass: %s", (url) => {
    expect(sent(url)).toContain("private machine");
  });

  it("keeps the other refusals for it", () => {
    expect(sent("https://user:pw@REPLACE-WITH-YOUR-ZIFFR-ADDRESS/x")).toContain("user name or password");
    expect(sent("https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS/x?token=abcdefgh")).toContain("key in it");
    expect(sent("https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS/webhook/abc")).toContain("webhook address");
    expect(said(checkKit({ ...good, "guide.md": "See https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS" }))).toContain("real web address");
  });

  it.each(["const u = 'https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS';", "(https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS)."])("is taken where it ends: %s", (url) => {
    expect(sent(url)).toBe("");
  });

  it.each(["https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS)@nas/x", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS'@nas", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS]x@nas", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS),@nas/x", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS).@nas/x", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS @nas/x"])("is not taken when the address reads on to another host: %s", (url) => {
    expect(sent(url)).toContain("user name or password");
  });

  it.each(["\t.nas.corp.local/x", "\n.nas.corp.local/x", " .nas.corp.local/x", ").nas.corp.local/x", "):3000/x", "'.nas.corp.local/x"])("is not taken when a host could be read on: %j", (tail) => {
    expect(sent(`https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS${tail}`)).toContain("private machine");
  });

  it.each(["https://replace-with-your-zuora-rest-host.nas.lan/x", "http://replace-with-your-zuora-rest-host", "https://replace-with-your-zuora-rest-host:8443/x", "https://replace-with-your-zuora-host"])("takes Zuora's placeholder only as it is written: %s", (url) => {
    expect(sent(url)).toContain("private machine");
  });

  // The ready-made automations (docs/automations) are what a partner kit starts from. A kit maker removes what an export
  // carries (credentials, webhookId); the Ziffr placeholder cannot be removed, so it must not be what refuses them.
  it("is not what refuses any ready-made automation", () => {
    const dir = new URL("../../../docs/automations/", import.meta.url);
    const templates = readdirSync(dir).filter((n) => /(?:-feed|-from-ziffr|-to-ziffr)\.json$/.test(n));
    expect(templates.length).toBeGreaterThan(20);
    const refusedForAddress = templates.filter((name) => said(checkKit({ ...good, "flows/sales.json": readFileSync(new URL(name, dir), "utf8") })).includes("private machine"));
    expect(refusedForAddress).toEqual([]);
    expect(templates.filter((name) => said(checkKit({ ...good, "flows/sales.json": readFileSync(new URL(name, dir), "utf8") })).includes("user name or password"))).toEqual([]);
  });
});

describe("an address that reads on into a login", () => {
  const login = "user name or password";
  const inFlow = (url: string) => said(checkKit({ ...good, "flows/sales.json": flow({ parameters: { url } }) }));
  const hosts = ["https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS", "https://example.com", "https://www.zohoapis.com", "www.zohoapis.com", "ssh://example.com", "https://"];
  const joins = [")@nas/x", "'@nas", '"@nas', "]x@nas", "),@nas/x", ",)@nas", " @nas", "\\@nas", `)${"a".repeat(300)}@nas/x`, `)${" ".repeat(5000)}@nas`];

  it.each(hosts.flatMap((host) => joins.map((join) => host + join)))("is refused for every host: %s", (url) => {
    expect(inFlow(url)).toContain(login);
  });

  it("is refused in words, encoded and inside another address", () => {
    expect(said(checkKit({ ...good, "guide.md": "https://example.com)@nas/x" }))).toContain(login);
    expect(inFlow("https://example.com%29%40nas/x")).toContain(login);
    expect(inFlow("https://example.com/x?to=https://example.com)@nas")).toContain(login);
  });

  it("leaves an address after a path alone", () => {
    expect(inFlow("https://example.com/ (mail a@example.com)")).toBe("");
  });

  it("stays quick on many addresses with nothing that ends them", { timeout: 10_000 }, () => {
    expect(inFlow(`${"www.a) ".repeat(20_000)}@nas`)).toContain(login);
  });
});

describe("code that reads like something private", () => {
  const code = (jsCode: string) => said(checkKit({ ...good, "flows/sales.json": flow({ parameters: { jsCode } }) }));

  it.each([
    "const d = due + 'T00:00:00.0000000';",
    "throw new Error('12/05/2026 is 5 December, or day-first (12/05/2026 is 12 May)');",
    "new Date(Date.parse(day + 'T00:00:00Z') + 86400000)",
    "such as https://www.zohoapis.com, https://www.zohoapis.eu or https://www.zohoapis.in.",
  ])("passes: %s", (text) => {
    expect(code(text)).toBe("");
  });

  it.each([
    ["call 00 49 170 1234567", "phone number"],
    ["at 00:00:00.0000000 ring", "phone number"],
    ["T00:00:00 0170 1234567", "phone number"],
    ["030/1234/5678", "phone number"],
    ["12/05/2026 0170 1234567", "phone number"],
    ["call + 86400000", "phone number"],
    ["(CN) + 86400000 1234", "phone number"],
    ["(mobile) +49 170 1234567", "phone number"],
    ["+49 30/12/1985", "phone number"],
    ["0049 30/12/1985", "phone number"],
    ["T00:00:00.0170 1234567", "phone number"],
    ["T00:00:00 49 170 1234567", "phone number"],
    ["see https://www.zohoapis.com,)@nas", "user name or password"],
    ["see https://nas, then", "private machine"],
    ["see https://nas.local, then", "private machine"],
    ["see http://printer, then", "private machine"],
  ])("still refuses: %s", (text, why) => {
    expect(code(text)).toContain(why);
  });

  it("keeps a date with slashes refused outside a flow as before", () => {
    expect(said(checkKit({ ...good, "guide.md": "12/05/2026" }))).toContain("phone number");
  });
});

describe("a web address path as a download makes one", () => {
  it("is refused: a published kit holds no live path", () => {
    const hook = (path: string) => checkKit({ ...good, "flows/sales.json": flow({ type: "n8n-nodes-base.webhook", parameters: { path } }) });
    expect(JSON.stringify(hook(`ziffr-ask-${"0f".repeat(18)}`))).toContain("web address path with an id");
    expect(hook("ziffr-ask-REPLACE-WITH-A-LONG-RANDOM-STRING").ok).toBe(true);
  });
});
