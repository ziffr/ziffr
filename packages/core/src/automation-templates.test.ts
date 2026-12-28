// Automation Templates (docs/automations): the n8n workflows that bridge a Webhook to a task list. Two tests that need
// no n8n and no account: the shape of each file, and a run of its Code nodes against the Webhook fixtures, signed with a
// test secret. What the other system does is tried by hand and written in each template's README.
import { readFileSync, readdirSync } from "node:fs";
import http from "node:http";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { feedTemplates } from "./feed-template-download";
import { signWebhookBody, verifyWebhookSignature } from "./webhook-send";

type Param = Record<string, unknown>;
type N8nNode = { id: string; name: string; type: string; parameters: Param; onError?: string };
type Workflow = { nodes: N8nNode[]; connections: Record<string, { main: { node: string }[][] }> };

const dir = new URL("../../../docs/automations/", import.meta.url);
const load = (file: string) => JSON.parse(readFileSync(new URL(file, dir), "utf8")) as Workflow;
const fixture = (name: string) => JSON.parse(readFileSync(new URL(`fixtures/${name}.json`, dir), "utf8"));
/** A fixture whose linked external tasks belong to `system` (the fixtures link microsoft-todo). */
const linkedTo = (name: string, system: string, id?: string) => { const f = fixture(name); f.data.external_ids = f.data.external_ids.map((e: Param) => ({ ...e, system, ...(id !== undefined ? { external_id: id } : {}) })); return f; };
/** The steps file (spec 0043) is written by hand and is no template: the generator does not make it. */
const STEPS_FILE = "template-steps.json";
const files = readdirSync(dir).filter((f) => f.endsWith(".json") && f !== STEPS_FILE);
/** The bridges between a Webhook and a task system (spec 0034); the Feed templates (spec 0043) have their own checks below. */
const bridges = files.filter((f) => /-(from|to)-ziffr\.json$/.test(f));
const feedFiles = files.filter((f) => f.endsWith("-feed.json"));

const ALLOWED = new Set(["n8n-nodes-base.webhook", "n8n-nodes-base.respondToWebhook", "n8n-nodes-base.scheduleTrigger", "n8n-nodes-base.manualTrigger", "n8n-nodes-base.set", "n8n-nodes-base.code", "n8n-nodes-base.switch", "n8n-nodes-base.if", "n8n-nodes-base.httpRequest", "n8n-nodes-base.merge", "n8n-nodes-base.stickyNote", "n8n-nodes-base.noOp"]);
const TRIGGERS = new Set(["n8n-nodes-base.webhook", "n8n-nodes-base.scheduleTrigger"]);

describe("every template in docs/automations: generated", () => {
  it("is exactly what scripts/automation-templates/generate.mjs writes (run it after a change, never edit a template by hand)", async () => {
    const { generate } = (await import(/* @vite-ignore */ new URL("../../../scripts/automation-templates/generate.mjs", import.meta.url).href)) as { generate: () => Record<string, string> };
    const made = generate();
    expect(Object.keys(made).sort()).toEqual([...files].sort());
    for (const [file, text] of Object.entries(made)) expect(readFileSync(new URL(file, dir), "utf8") === text, `${file} differs from the generator's output`).toBe(true);
  });
});

describe("every template in docs/automations: shape", () => {
  it("has two files for each system", () => {
    expect(bridges.length).toBeGreaterThanOrEqual(2);
    for (const f of bridges) expect(f).toMatch(/^[a-z-]+-(from|to)-ziffr\.json$/);
  });
  it("holds nothing else but the Feed templates and their index", () => {
    expect([...files].sort()).toEqual([...bridges, ...feedFiles, "feed-templates.json"].sort());
  });
  for (const file of bridges) {
    const wf = load(file);
    it(`${file}: ids and names are unique, connections name real nodes, only allowed node types`, () => {
      expect(new Set(wf.nodes.map((n) => n.id)).size).toBe(wf.nodes.length);
      expect(new Set(wf.nodes.map((n) => n.name)).size).toBe(wf.nodes.length);
      const names = new Set(wf.nodes.map((n) => n.name));
      for (const [from, out] of Object.entries(wf.connections)) {
        expect(names.has(from)).toBe(true);
        for (const link of out.main.flat()) expect(names.has(link.node)).toBe(true);
      }
      for (const n of wf.nodes) expect(ALLOWED.has(n.type), `${n.name}: ${n.type}`).toBe(true);
    });
    it(`${file}: one trigger, and every other node is reached from it`, () => {
      // A manual start beside the one trigger (so a person can press Execute workflow) starts the same path.
      const triggers = wf.nodes.filter((n) => TRIGGERS.has(n.type) && n.type !== "n8n-nodes-base.manualTrigger");
      expect(triggers).toHaveLength(1);
      const reached = new Set([triggers[0].name, ...wf.nodes.filter((n) => n.type === "n8n-nodes-base.manualTrigger").map((n) => n.name)]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const [from, out] of Object.entries(wf.connections)) if (reached.has(from)) for (const l of out.main.flat()) if (!reached.has(l.node)) { reached.add(l.node); grew = true; }
      }
      for (const n of wf.nodes) if (n.type !== "n8n-nodes-base.stickyNote") expect(reached.has(n.name), n.name).toBe(true);
    });
    it(`${file}: holds no key, only placeholders, and a placeholder Webhook path`, () => {
      const text = JSON.stringify(wf);
      expect(text).not.toMatch(/whsec_[A-Za-z0-9]{8,}|zk_[A-Za-z0-9_]{8,}|sk-[A-Za-z0-9]{10,}|Bearer [A-Za-z0-9]|eyJ[A-Za-z0-9]{10,}/);
      const settings = wf.nodes.find((n) => n.name === "Settings")!;
      const values = ((settings.parameters.assignments as { assignments: { value: string }[] }).assignments).map((a) => a.value);
      for (const v of values) expect(v).toMatch(/^(https:\/\/)?REPLACE-WITH-/);
      const hook = wf.nodes.find((n) => n.type === "n8n-nodes-base.webhook");
      if (hook) {
        expect(hook.parameters.path).toMatch(/REPLACE/);
        expect((hook.parameters.options as Param).rawBody).toBe(true);
        expect(hook.parameters.responseMode).toBe("responseNode");
      }
    });
    it(`${file}: every Code node is valid JavaScript`, () => {
      for (const n of wf.nodes.filter((x) => x.type === "n8n-nodes-base.code")) expect(() => new vm.Script(`(async function(){${n.parameters.jsCode}})`), n.name).not.toThrow();
    });
  }
});

// ---- Feed templates (spec 0043) ----

const FEED_ALLOWED = new Set([...ALLOWED, "n8n-nodes-base.googleSheets", "n8n-nodes-base.microsoftExcel", "n8n-nodes-base.notion", "n8n-nodes-base.airtable", "n8n-nodes-base.googleBigQuery", "n8n-nodes-base.snowflake", "n8n-nodes-base.switch", "n8n-nodes-base.wait", "n8n-nodes-base.merge", "n8n-nodes-base.jwt", "n8n-nodes-base.removeDuplicates"]);
/** The nodes of a Feed template's "When something changes" path (spec 0110), beside the scheduled read every template has. */
/** The "When something changes" nodes of the other templates (spec 0142), shipped switched off. */
const ON_CHANGE = new Set(["Something changed", "Webhook settings", "Check the signature", "One read a minute", "Wait for the rest", "Forget the call"]);
/** Reads that run beside another one, so the walk along the first output of each node does not meet them. */
const SIDE_BY_SIDE: Record<string, string[]> = {};
const CHANGE_PATH: Record<string, string[]> = { "airtable-feed.json": ["Airtable pings", "Keep the webhook alive", "Webhook settings", "Check the ping", "Read what changed", "Keep the cursor", "Only on the daily visit", "Refresh the webhook"] };
/** The quarters of a Fiscal Year from January, as the Period node of the Attio template lists them, up to and including the Nth. */
const attioQuarters = (year: number, upTo: number) =>
  [0, 1, 2, 3].slice(0, upTo).map((k) => ({ first: new Date(Date.UTC(year, k * 3, 1)).toISOString().slice(0, 10), last: new Date(Date.UTC(year, k * 3 + 3, 0)).toISOString().slice(0, 10), fromMs: Date.UTC(year, k * 3, 1), beforeMs: Date.UTC(year, k * 3 + 3, 1) }));
/** The second way into the Attio template (a Webhook of Attio, near-time updates): its nodes are not on the weekly chain. */
const ATTIO_WEBHOOK_PATH = new Set(["Attio update", "Is scheduled run", "Verify Attio event", "Read Deals object", "Pick Deals events", "Wait for more changes", "Release the lock"]);
type FeedIndex = { templates: { id: string; label: string; file: string; guide: string; reads: string; needs: string }[] };

describe("Feed templates in docs/automations (spec 0043)", () => {
  const index = JSON.parse(readFileSync(new URL("feed-templates.json", dir), "utf8")) as FeedIndex;
  it("are listed, once each, with a guide", () => {
    expect(index.templates.map((t) => t.file).sort()).toEqual([...feedFiles].sort());
    expect(new Set(index.templates.map((t) => t.id)).size).toBe(index.templates.length);
    for (const t of index.templates) {
      expect(t.id).toMatch(/^[a-z][a-z0-9-]{0,39}$/);
      expect(readFileSync(new URL(t.guide, dir), "utf8").length, t.guide).toBeGreaterThan(200);
    }
  });
  it("the list a person downloads from in the app (feedTemplates) holds every template of the index, Attio forecast among them", () => {
    const listed = feedTemplates().map((t) => t.id);
    expect(listed.sort()).toEqual(index.templates.map((t) => t.id).sort());
    expect(listed).toContain("attio-forecast");
    expect(listed).toContain("zoho-forecast");
  });
  for (const file of feedFiles) {
    const wf = load(file);
    it(`${file}: sound graph, one schedule trigger, only allowed nodes, every node reached`, () => {
      expect(new Set(wf.nodes.map((n) => n.id)).size).toBe(wf.nodes.length);
      const names = new Set(wf.nodes.map((n) => n.name));
      expect(names.size).toBe(wf.nodes.length);
      for (const [from, out] of Object.entries(wf.connections)) { expect(names.has(from)).toBe(true); for (const l of out.main.flat()) expect(names.has(l.node)).toBe(true); }
      for (const n of wf.nodes) expect(FEED_ALLOWED.has(n.type), `${n.name}: ${n.type}`).toBe(true);
      // The manual start (so a person can press Execute workflow) sits beside the schedule and starts the same path; it is not a trigger of its own kind here.
      const manual = wf.nodes.filter((n) => n.type === "n8n-nodes-base.manualTrigger");
      expect(manual).toHaveLength(1);
      const triggers = wf.nodes.filter((n) => TRIGGERS.has(n.type) && n.type !== "n8n-nodes-base.manualTrigger");
      // Airtable can push (spec 0110): its change path adds a webhook and a daily visit, both shipped switched off.
      // Attio can push too (a Webhook of Attio, near-time updates): the weekly schedule and the webhook.
      const types = triggers.map((n) => n.type);
      expect(file === "attio-forecast-feed.json" ? [...types].sort() : types).toEqual(file in CHANGE_PATH ? ["n8n-nodes-base.scheduleTrigger", "n8n-nodes-base.webhook", "n8n-nodes-base.scheduleTrigger"] : file === "attio-forecast-feed.json" ? ["n8n-nodes-base.scheduleTrigger", "n8n-nodes-base.webhook"] : ["n8n-nodes-base.scheduleTrigger", "n8n-nodes-base.webhook"]);
      if (!(file in CHANGE_PATH) && file !== "attio-forecast-feed.json") expect(triggers.map((n) => (n as { disabled?: boolean }).disabled === true)).toEqual([false, true]);
      if (file in CHANGE_PATH) expect(triggers.map((n) => (n as { disabled?: boolean }).disabled === true)).toEqual([false, true, true]);
      const reached = new Set([...triggers, ...manual].map((n) => n.name));
      for (let grew = true; grew; ) { grew = false; for (const [from, out] of Object.entries(wf.connections)) if (reached.has(from)) for (const l of out.main.flat()) if (!reached.has(l.node)) { reached.add(l.node); grew = true; } }
      for (const n of wf.nodes) if (n.type !== "n8n-nodes-base.stickyNote") expect(reached.has(n.name), n.name).toBe(true);
    });
    it(`${file}: holds no key and only placeholders, sends to the Feed endpoint with the key in a credential`, () => {
      const text = JSON.stringify(wf);
      expect(text).not.toMatch(/whsec_[A-Za-z0-9]{8,}|zk_[A-Za-z0-9_]{8,}|sk-[A-Za-z0-9]{10,}|Bearer [A-Za-z0-9]|eyJ[A-Za-z0-9]{10,}/);
      const settings = wf.nodes.find((n) => n.name === "Settings")!;
      for (const a of (settings.parameters.assignments as { assignments: { name: string; value: string }[] }).assignments) {
        // The optional settings of a template (Airtable's field names, map and unit) ship empty, which means "as before".
        if (a.value === "" && ["Metric field", "Value field", "Period field", "Period unit", "Metric map"].includes(a.name)) continue;
        // How long after its end a period is still read as "now", and how many ended periods are looked at: working defaults.
        if (["closingDays", "lookback"].includes(a.name) && /^\d+$/.test(a.value)) continue;
        // Zuora: whose currency a subscription is counted in: a working default.
        if (a.name === "currencyFrom" && a.value === "account") continue;
        // Zuora: whether credit memos exist (Invoice Settlement): a working default.
        if (a.name === "creditMemos" && a.value === "yes") continue;
        // NetSuite: whether the account has subsidiaries, and its primary accounting book: working defaults.
        if ((a.name === "oneWorld" && a.value === "yes") || (a.name === "accountingBook" && a.value === "1")) continue;
        expect(a.value).toMatch(/^(https:\/\/)?REPLACE-WITH-/);
      }
      const send = wf.nodes.find((n) => n.name === "Send to Ziffr")!;
      expect(String(send.parameters.url)).toContain("/api/v1/feed/observations");
      expect(send.parameters).toMatchObject({ method: "POST", authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth" });
      expect(JSON.stringify(send.parameters.headerParameters)).not.toMatch(/authorization/i);
      expect(JSON.stringify(send)).toContain("Ziffr Feed Key");
    });
    it(`${file}: every Code node is valid JavaScript`, () => {
      for (const n of wf.nodes.filter((x) => x.type === "n8n-nodes-base.code")) expect(() => new vm.Script(`(async function(){${n.parameters.jsCode}})`), n.name).not.toThrow();
    });
  }
});

/** What GET /api/v1/feed answers: the Feed's Metrics with the periods that already hold a value. */
const overview = (metrics: Param[]) => ({ name: "Feed", year_start_month: 1, metrics: { items: metrics, next: null } });
/** A Feed template's two Code nodes in turn, as n8n runs them: the source's "Figures", then the shared "Shape values". */
async function shaped(wf: Workflow, input: { items?: { json: Param }[]; nodes?: Record<string, { json: Param }[]> }, filled: Param[] = []) {
  const nodes = { ...input.nodes, "What is filled": [{ json: overview(filled) }] };
  return runNode(wf, "Shape values", { items: await runNode(wf, "Figures", { items: input.items ?? [], nodes }), nodes });
}

describe("google-sheets-feed.json: from rows to the items a Feed takes", () => {
  const wf = load("google-sheets-feed.json");
  const shape = (rows: Param[], filled: Param[] = []) => shaped(wf, { items: rows.map((json) => ({ json })) }, filled).then((x) => x[0].json as { items: Param[]; skipped: { row: number; why: string }[]; key: string });
  // What POST /api/v1/feed/observations takes (apps/web/src/app/api/v1/schemas.ts FeedItem): a slug, an optional first day, a number.
  const accepted = (i: Param) => Object.keys(i).every((k) => ["metric", "period", "value"].includes(k)) && /^[a-z0-9][a-z0-9-]{0,99}$/.test(String(i.metric)) && typeof i.value === "number" && Number.isFinite(i.value) && (i.period === undefined || /^\d{4}-\d{2}-\d{2}$/.test(String(i.period)));

  it("sends a Metric's number for the current period, or for the period named, and nothing else of a row", async () => {
    const out = await shape([
      { metric: "headcount", value: "42", note: "left out", secret: "left out" },
      { metric: " attrition ", value: 3.5, period: "2026-10-01" },
    ]);
    expect(out.items).toEqual([{ metric: "headcount", value: 42 }, { metric: "attrition", period: "2026-10-01", value: 3.5 }]);
    for (const i of out.items) expect(accepted(i)).toBe(true);
    expect(out.skipped).toEqual([]);
  });
  it("skips, and says why by row, what a Feed would refuse; empty rows are not mistakes", async () => {
    const out = await shape([
      { metric: "ok", value: "1" },
      { metric: "", value: "" },
      { metric: "Not A Slug", value: "1" },
      { metric: "words", value: "twelve" },
      { metric: "percent", value: "12%" },
      { metric: "late", value: "1", period: "1 October" },
      { metric: "ok", value: "2" },
    ]);
    expect(out.items).toEqual([{ metric: "ok", value: 1 }]);
    expect(out.skipped.map((x) => x.row)).toEqual([4, 5, 6, 7, 8]);
    expect(out.skipped.map((x) => x.why).join("|")).toMatch(/Metric slug.*plain number.*plain number.*YYYY-MM-DD.*twice/);
  });
  it("takes at most 500 items, and fails the run when there is nothing to send", async () => {
    const many = await shape(Array.from({ length: 502 }, (_, i) => ({ metric: `m-${i}`, value: String(i) })));
    expect(many.items).toHaveLength(500);
    expect(many.skipped).toHaveLength(2);
    await expect(shape([{ metric: "", value: "" }])).rejects.toThrow(/No row holds a Metric slug and a number/);
  });
  it("gives the same key for the same rows and another for other rows, so a retry records nothing twice", async () => {
    const a = await shape([{ metric: "x", value: "1" }]);
    expect((await shape([{ metric: "x", value: "1" }])).key).toBe(a.key);
    expect((await shape([{ metric: "x", value: "2" }])).key).not.toBe(a.key);
    expect(a.key.length).toBeLessThan(100);
  });
  it("fails the run on a refused item, and counts the others", async () => {
    const nodes = { "Shape values": [{ json: { skipped: [] } }] };
    const ok = await runNode(wf, "Check the answers", { items: [{ json: { results: [{ status: "recorded" }, { status: "awaiting_approval" }, { status: "locked" }] } }], nodes });
    expect(ok[0].json).toMatchObject({ recorded: 1, waitingForApproval: 1, proposedAsCorrection: 1 });
    await expect(runNode(wf, "Check the answers", { items: [{ json: { results: [{ status: "recorded" }, { status: "refused", metric: "nope", period: null, code: "not_found", detail: "No such Metric." }] } }], nodes })).rejects.toThrow(/refused 1 of 2.*nope.*not_found/);
  });
});

describe("Feed templates ride out Ziffr being down (node What now)", () => {
  const wf = load("google-sheets-feed.json");
  const now = async (answer: Param, runIndex = 0) => {
    const code = String(wf.nodes.find((n) => n.name === "What now")!.parameters.jsCode);
    const shapedItem = { json: { items: [{ metric: "x", value: 1 }], key: "k-1" } };
    const fn = vm.runInNewContext(`(async function(){${code}})`, { $input: { first: () => ({ json: answer }) }, $: () => ({ first: () => shapedItem }), $runIndex: runIndex, Math, Number, String, Array, Object, console: { log: () => {} } }) as () => Promise<{ json: Param }[]>;
    return (await fn())[0].json;
  };
  const reply = (statusCode: number, body: Param = {}, headers: Param = {}) => ({ statusCode, headers, body });
  it("waits on a lost answer, 429, 500, 502, 503 and 504, with the same items and key, and longer each time", async () => {
    for (const status of [429, 500, 502, 503, 504]) expect(await now(reply(status))).toMatchObject({ action: "wait", waitSeconds: 30, key: "k-1", items: [{ metric: "x", value: 1 }] });
    expect(await now({ error: "ECONNREFUSED" })).toMatchObject({ action: "wait", lastStatus: "network error" });
    expect(await Promise.all([0, 1, 2, 3, 4, 5, 20].map(async (i) => (await now(reply(503), i)).waitSeconds))).toEqual([30, 60, 120, 240, 480, 600, 600]);
  });
  it("waits for Retry-After when sent, at most an hour, and 5 seconds on a 409 without it", async () => {
    expect((await now(reply(503, {}, { "retry-after": "7" }))).waitSeconds).toBe(7);
    expect((await now(reply(503, {}, { "retry-after": "999999" }))).waitSeconds).toBe(3600);
    expect(await now(reply(409, { error: { code: "in_progress" } }))).toMatchObject({ action: "wait", waitSeconds: 5 });
    expect((await now(reply(409, { error: { code: "in_progress" } }, { "retry-after": "2" }))).waitSeconds).toBe(2);
  });
  it("stops at once on 400, 401, 403, 404 and a 409 idempotency_conflict, and after 150 tries", async () => {
    for (const status of [400, 401, 403, 404]) expect((await now(reply(status, { error: { code: "x", message: "no" } }))).action).toBe("stop");
    expect(await now(reply(409, { error: { code: "idempotency_conflict", message: "other items" } }))).toMatchObject({ action: "stop", why: expect.stringContaining("The same Idempotency-Key was used for other numbers") });
    expect((await now(reply(503), 148)).action).toBe("wait");
    expect((await now(reply(503), 149)).action).toBe("lookup");
  });
  it("waits on 409 in_progress for Retry-After (5 when missing) and reports items_done", async () => {
    expect(await now(reply(409, { error: { code: "in_progress", items_done: 34 } }, { "retry-after": "5" }))).toMatchObject({ action: "wait", waitSeconds: 5, progress: expect.stringContaining("34 of 1") });
    expect((await now(reply(409, { error: { code: "in_progress", items_done: 0 } }))).waitSeconds).toBe(5);
  });
  it("is done on a 2xx, and stops when a value was refused", async () => {
    expect((await now(reply(200, { results: [{ status: "recorded" }, { status: "locked" }] }))).action).toBe("done");
    expect(await now(reply(200, { results: [{ status: "refused", metric: "nope", code: "not_found", detail: "No such Metric." }] }))).toMatchObject({ action: "stop", why: expect.stringMatching(/refused 1 of 1.*nope.*not_found/) });
  });
  it("ends in one error node that fails the run with the reason", async () => {
    await expect(runNode(wf, "Ziffr did not take the values", { items: [{ json: { tries: 2, why: "nope" } }] })).rejects.toThrow(/try 2.*nope/);
  });
});

describe("Feed templates after a crash: a fake Ziffr answers the real codes", () => {
  const wf = load("google-sheets-feed.json");
  const code = (name: string) => String(wf.nodes.find((n) => n.name === name)!.parameters.jsCode);
  const shapedItem = { json: { items: [{ metric: "a", value: 1 }, { metric: "b", value: 2 }, { metric: "c", value: 3 }], key: "crm/2026-12-09" } };
  /** n8n's "Send to Ziffr" (full answer, never fails on a status) against the fake server, then "What now". */
  async function send(base: string, runIndex: number) {
    const r = await fetch(`${base}/api/v1/feed/observations`, { method: "POST", headers: { "idempotency-key": shapedItem.json.key, "content-type": "application/json" }, body: "{}" });
    const answer = { statusCode: r.status, headers: Object.fromEntries(r.headers), body: await r.json() };
    const fn = vm.runInNewContext(`(async function(){${code("What now")}})`, { $input: { first: () => ({ json: answer }) }, $: () => ({ first: () => shapedItem }), $runIndex: runIndex, Math, Number, String, Array, Object, console: { log: () => {} } }) as () => Promise<{ json: Param }[]>;
    return (await fn())[0].json;
  }
  /** The error node after "What Ziffr recorded" (a real GET to the fake status endpoint, like the HTTP Request node). */
  async function giveUp(base: string, what: Param) {
    let lookup: Param;
    try { const r = await fetch(`${base}/api/v1/idempotency/${encodeURIComponent(shapedItem.json.key)}`); lookup = { statusCode: r.status, headers: {}, body: await r.json() }; } catch (e) { lookup = { error: String(e) }; }
    const fn = vm.runInNewContext(`(async function(){${code("Ziffr did not take the values")}})`, { $input: { first: () => ({ json: lookup }) }, $: () => ({ itemMatching: () => ({ json: what }) }), Number, String, Array, Object, Error }) as () => Promise<unknown>;
    return fn();
  }
  const serve = async (handler: (req: http.IncomingMessage, res: http.ServerResponse) => void) => {
    const server = http.createServer(handler);
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    return { base: `http://127.0.0.1:${(server.address() as { port: number }).port}`, close: () => new Promise((ok) => server.close(ok)) };
  };
  const reply = (res: http.ServerResponse, status: number, body: Param, headers: Record<string, string> = {}) => { res.writeHead(status, { "content-type": "application/json", ...headers }); res.end(JSON.stringify(body)); };

  it("waits twice on 409 in_progress (Retry-After 5, items_done shown), then is done on the 200", async () => {
    let calls = 0;
    const fake = await serve((_req, res) => (++calls <= 2 ? reply(res, 409, { error: { code: "in_progress", message: "running", items_done: calls * 10 } }, { "retry-after": "5" }) : reply(res, 200, { results: [{ status: "recorded" }] })));
    try {
      const a = await send(fake.base, 0), b = await send(fake.base, 1), c = await send(fake.base, 2);
      expect(a).toMatchObject({ action: "wait", waitSeconds: 5, progress: expect.stringContaining("10 of 3"), key: "crm/2026-12-09" });
      expect(b).toMatchObject({ action: "wait", waitSeconds: 5, progress: expect.stringContaining("20 of 3") });
      expect(c.action).toBe("done");
    } finally { await fake.close(); }
  });
  it("stops at once on 409 idempotency_conflict, saying the key was used for other numbers", async () => {
    const fake = await serve((_req, res) => reply(res, 409, { error: { code: "idempotency_conflict", message: "other body" } }));
    try { expect(await send(fake.base, 0)).toMatchObject({ action: "stop", why: "The same Idempotency-Key was used for other numbers. Key: crm/2026-12-09." }); } finally { await fake.close(); }
  });
  it("on give-up asks the status endpoint and reports items_done of items_total and the refused items", async () => {
    const fake = await serve((req, res) => (req.url === "/api/v1/idempotency/crm%2F2026-12-09"
      ? reply(res, 200, { state: "done", items_total: 3, items_done: 3, updated_at: "2026-12-09T10:00:00Z", results: [{ status: "recorded" }, { status: "refused", metric: "b", period: "2026-11-01", code: "locked", detail: "The period is locked." }, { status: "recorded" }] })
      : reply(res, 404, { error: { code: "not_found", message: "Not found." } })));
    try {
      await expect(giveUp(fake.base, { action: "lookup", tries: 150, why: "Ziffr kept answering 503 for 150 tries. Key: crm/2026-12-09." })).rejects.toThrow(/try 150.*503.*3 of 3 items recorded.*Refused: b 2026-11-01 \(locked\): The period is locked\..*Do not send the recorded ones again/);
    } finally { await fake.close(); }
  });
  it("falls back to the old message when the lookup itself fails or finds nothing", async () => {
    const fake = await serve((_req, res) => reply(res, 404, { error: { code: "not_found", message: "Not found." } }));
    const what = { action: "lookup", tries: 150, why: "Ziffr kept answering 503 for 150 tries. Key: k." };
    const old = /^Ziffr did not take the values \(try 150\): Ziffr kept answering 503 for 150 tries\. Key: k\.$/;
    try { await expect(giveUp(fake.base, what)).rejects.toThrow(old); } finally { await fake.close(); }
    await expect(giveUp("http://127.0.0.1:1", what)).rejects.toThrow(old);
  });
  it("routes a give-up through the lookup and every other stop straight to the error node", () => {
    const link = (from: string) => (wf.connections[from] as { main: { node: string }[][] }).main.map((o) => o.map((c) => c.node));
    expect(link("Route")).toEqual([["Check the answers"], ["Wait to try again"], ["Ziffr did not take the values"], ["What Ziffr recorded"]]);
    expect(link("What Ziffr recorded")).toEqual([["Ziffr did not take the values"]]);
    const asked = wf.nodes.find((n) => n.name === "What Ziffr recorded")!;
    expect(asked.parameters).toMatchObject({ method: "GET", authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth" });
    expect(String(asked.parameters.url)).toContain("/api/v1/idempotency/{{ encodeURIComponent($json.key) }}");
    expect(JSON.stringify(asked)).toContain("Ziffr Feed Key");
    expect(asked.onError).toBe("continueRegularOutput");
  });
});

describe("stripe-feed.json and hubspot-feed.json: only reads, only figures", () => {
  for (const file of ["stripe-feed.json", "hubspot-feed.json"]) {
    it(`${file}: never writes to the other system, and runs once a month for the month that ended`, () => {
      const wf = load(file);
      for (const n of wf.nodes.filter((x) => x.type === "n8n-nodes-base.httpRequest" && x.name !== "Send to Ziffr" && x.name !== "What is filled" && x.name !== "What Ziffr recorded")) {
        const method = String(n.parameters.method);
        const url = String(n.parameters.url);
        // Stripe is read with GET; HubSpot's search is a POST that only reads (its address says so).
        expect(method === "GET" || (method === "POST" && /\/crm\/v3\/objects\/(deals|contacts)\/search$/.test(url)), `${n.name}: ${method} ${url}`).toBe(true);
        expect(url).toMatch(/^https:\/\/api\.(stripe\.com\/v1\/subscriptions|hubapi\.com\/crm\/v3\/objects\/(deals|contacts)\/search)$/);
        expect(n.parameters.authentication).toBe("predefinedCredentialType");
      }
      const trigger = wf.nodes.find((n) => n.type === "n8n-nodes-base.scheduleTrigger")!;
      expect(JSON.stringify(trigger.parameters)).toContain('"months"');
    });
  }
});

describe("excel-feed.json: from the rows of an Excel table to plain rows", () => {
  const wf = load("excel-feed.json");
  const figures = (rows: Param[]) => runNode(wf, "Figures", { items: rows.map((json) => ({ json })) }).then((x) => x[0].json as { rows: Param[]; none: string });
  const shape = (rows: Param[]) => shaped(wf, { items: rows.map((json) => ({ json })) }).then((x) => x[0].json as { items: Param[]; skipped: { row: number; why: string }[] });
  it("only reads: one table, Get Rows, with the login in n8n's credential", () => {
    const read = wf.nodes.find((n) => n.name === "Read the table")!;
    expect(read.parameters).toMatchObject({ resource: "table", operation: "getRows", returnAll: true });
    expect(JSON.stringify(read)).toContain("microsoftExcelOAuth2Api");
    expect(wf.nodes.filter((n) => n.type === "n8n-nodes-base.microsoftExcel")).toHaveLength(1);
  });
  it("turns an Excel date (days since 30 December 1899) into the day it stands for, and leaves a day written out alone", async () => {
    const out = await figures([
      { metric: "a", value: 1, period: 45931 },          // 2025-10-01
      { metric: "b", value: 2, period: 46296 },          // 2026-10-01
      { metric: "c", value: 3, period: "46296" },        // the same, as text
      { metric: "d", value: 4, period: 46296.75 },       // a time of day on it: the day
      { metric: "e", value: 5, period: "2026-10-01" },   // already a day
      { metric: "f", value: 6 },                         // no period: the current one
    ]);
    expect(out.rows.map((r) => r.period)).toEqual(["2025-10-01", "2026-10-01", "2026-10-01", "2026-10-01", "2026-10-01", undefined]);
  });
  it("leaves a number that cannot be a date as it is, so it is refused with its row named", async () => {
    const out = await shape([{ metric: "ok", value: 1 }, { metric: "x", value: 1, period: 5 }, { metric: "y", value: 1, period: 99999999 }]);
    expect(out.items).toEqual([{ metric: "ok", value: 1 }]);
    expect(out.skipped.map((s) => s.row)).toEqual([3, 4]);
    expect(out.skipped.every((s) => /YYYY-MM-DD/.test(s.why))).toBe(true);
  });
  it("reads headers without regard to capitals or spaces, sends only the three columns, and skips what Ziffr would refuse", async () => {
    const out = await shape([
      { " Metric ": "headcount", VALUE: 42, Period: 45931, Notes: "left out", Secret: "left out" },
      { metric: "Not A Slug", value: 1 },
      { metric: "pct", value: "12%" },
      { metric: "", value: "" },
    ]);
    expect(out.items).toEqual([{ metric: "headcount", period: "2025-10-01", value: 42 }]);
    expect(JSON.stringify(out)).not.toMatch(/left out/);
    expect(out.skipped.map((s) => s.row)).toEqual([3, 4]);
  });
  it("fails the run, in words, when the table holds nothing to send", async () => {
    await expect(shape([{ metric: "", value: "" }])).rejects.toThrow(/the table has the columns metric, value/);
  });
});

describe("airtable-feed.json: from the records of an Airtable table to plain rows", () => {
  const wf = load("airtable-feed.json");
  const figures = (records: Param[]) => runNode(wf, "Figures", { items: records.map((json) => ({ json })) }).then((x) => x[0].json as { rows: Param[] });
  it("only reads: one search of one table, the token in n8n's credential", () => {
    const read = wf.nodes.filter((n) => n.type === "n8n-nodes-base.airtable");
    expect(read.map((n) => n.name)).toEqual(["Read the table"]);
    expect(read[0].parameters).toMatchObject({ resource: "record", operation: "search", authentication: "airtableTokenApi" });
    expect(JSON.stringify(read[0])).toContain("airtableTokenApi");
    expect(JSON.stringify(wf)).not.toMatch(/pat[A-Za-z0-9]{10,}\.[a-f0-9]{20,}/);
  });
  it("reads field names without regard to capitals, whether the fields sit under fields or flat, and copies nothing else", async () => {
    const out = await figures([
      { id: "rec1", fields: { " Metric ": "headcount", VALUE: 42, Period: "2025-10-01T00:00:00.000Z", Notes: "left out" } },
      { id: "rec2", metric: "cost", value: 7 },
    ]);
    expect(out.rows).toEqual([{ row: 1, metric: "headcount", value: 42, period: "2025-10-01" }, { row: 2, metric: "cost", value: 7, period: undefined }]);
    expect(JSON.stringify(out)).not.toMatch(/left out/);
  });
  it("leaves text, lists and empty values empty, so Ziffr's checks refuse the row with its number", async () => {
    const out = await figures([{ fields: { metric: "a", value: "5" } }, { fields: { metric: "b", value: [5] } }, { fields: {} }]);
    expect(out.rows.map((r) => r.value)).toEqual([undefined, undefined, undefined]);
  });
  it("reads the first 500 records only", async () => {
    const out = await figures(Array.from({ length: 501 }, () => ({ fields: { metric: "a", value: 1 } })));
    expect(out.rows).toHaveLength(500);
  });

  describe("settings for a table that already exists", () => {
    const set = (s: Param) => ({ Settings: [{ json: s }] });
    const run = (s: Param, records: Param[]) => runNode(wf, "Figures", { items: records.map((json) => ({ json })), nodes: set(s) }).then((x) => x[0].json as { rows: Param[]; skipped: { row: number; why: string }[]; none: string });
    const old = [{ id: "rec1", fields: { Metric: "m-a", Value: 1, Period: "2025-10-01T10:00:00.000Z" } }, { fields: { metric: "m-b", value: "2" } }, { fields: { metric: "m-c", value: 3, period: "2025-10-17" } }];
    it("all settings empty gives exactly the output of no Settings node at all", async () => {
      const plain = await figures(old);
      const empty = await run({ "Metric field": "", "Value field": " ", "Period field": "", "Period unit": "", "Metric map": "" }, old);
      expect(empty.rows).toEqual(plain.rows);
      expect(empty.skipped).toEqual([]);
    });
    it("reads the fields named in the settings, without regard to capitals or spaces", async () => {
      const out = await run({ "Metric field": " Phase ", "Value field": "WERT", "Period field": "Erwarteter Abschluss" }, [{ fields: { phase: "m-a", Wert: 5.5, "Erwarteter Abschluss ": "2025-10-01", metric: "other", value: 9 } }]);
      expect(out.rows).toEqual([{ row: 1, metric: "m-a", value: 5.5, period: "2025-10-01" }]);
    });
    it("maps the words of the Metric field to slugs, uses an unmapped word that is a slug, and skips the rest naming row and word only", async () => {
      const out = await run({ "Metric map": '{"Lead":"zt-lead","Erstgespräch":"zt-erstgespraech"}' }, [
        { fields: { metric: "Lead", value: 1 } }, { fields: { metric: " Erstgespräch ", value: 2 } }, { fields: { metric: "already-a-slug", value: 3 } },
        { fields: { metric: "Won Deal", value: 4, secret: "left out" } },
      ]);
      expect(out.rows.map((r) => r.metric)).toEqual(["zt-lead", "zt-erstgespraech", "already-a-slug"]);
      expect(out.skipped).toHaveLength(1);
      expect(out.skipped[0].row).toBe(4);
      expect(out.skipped[0].why).toContain("Won Deal");
      expect(JSON.stringify(out)).not.toMatch(/left out/);
    });
    it("says why when every row was skipped", async () => {
      const out = await run({ "Metric map": '{"Lead":"zt-lead"}' }, [{ fields: { metric: "Other Thing", value: 1 } }]);
      expect(out.rows).toEqual([]);
      expect(out.none).toMatch(/Row 1: .*Other Thing/);
    });
    it("fails in plain words for invalid JSON, a map that is not an object, a bad slug in it, an unknown unit or a long field name", async () => {
      await expect(run({ "Metric map": "{Lead:" }, old)).rejects.toThrow(/Metric map is not valid JSON/);
      await expect(run({ "Metric map": '["a"]' }, old)).rejects.toThrow(/Metric map must be one JSON object/);
      await expect(run({ "Metric map": '{"Lead":"Not A Slug"}' }, old)).rejects.toThrow(/not a Metric slug/);
      await expect(run({ "Period unit": "fortnight" }, old)).rejects.toThrow(/Period unit "fortnight" is not one of day, week, month, quarter, year/);
      await expect(run({ "Value field": "x".repeat(101) }, old)).rejects.toThrow(/Value field is too long/);
    });
    it("snaps the date to the first day of its unit, in UTC, from the first ten characters", async () => {
      const at = async (unit: string, d: string) => (await run({ "Period unit": unit }, [{ fields: { metric: "a", value: 1, period: d } }])).rows[0].period;
      expect(await at("day", "2024-02-29")).toBe("2024-02-29");
      expect(await at("month", "2024-02-29")).toBe("2024-02-01");
      expect(await at("month", "2025-12-31")).toBe("2025-12-01");
      expect(await at("month", "2026-01-01")).toBe("2026-01-01");
      expect(await at("month", "2025-10-17T23:59:59.000Z")).toBe("2025-10-01");
      expect(await at("week", "2026-12-11")).toBe("2026-12-07"); // a Friday
      expect(await at("week", "2026-12-07")).toBe("2026-12-07"); // a Monday
      expect(await at("week", "2026-12-13")).toBe("2026-12-07"); // a Sunday
      expect(await at("week", "2026-01-01")).toBe("2025-12-29"); // across the year
      expect(await at("week", "2024-03-01")).toBe("2024-02-26"); // across a leap day
      expect(await at("quarter", "2026-03-31")).toBe("2026-01-01");
      expect(await at("quarter", "2026-04-01")).toBe("2026-04-01");
      expect(await at("quarter", "2026-09-30")).toBe("2026-07-01");
      expect(await at("quarter", "2025-12-31")).toBe("2025-10-01");
      expect(await at("year", "2024-12-31")).toBe("2024-01-01");
      expect(await at("year", "2024-02-29")).toBe("2024-01-01");
      expect(await at(" MONTH ", "2025-11-15")).toBe("2025-11-01");
    });
    it("leaves an empty or impossible date as it is, for Ziffr's checks to refuse", async () => {
      const at = async (d: unknown) => (await run({ "Period unit": "month" }, [{ fields: { metric: "a", value: 1, period: d } }])).rows[0].period;
      expect(await at(undefined)).toBeUndefined();
      expect(await at("")).toBeUndefined();
      expect(await at("2025-02-30")).toBe("2025-02-30");
      expect(await at("next week")).toBe("next week");
    });
    it("lists the new settings in the Settings node, each empty", () => {
      const names = (wf.nodes.find((n) => n.name === "Settings")!.parameters as { assignments: { assignments: { name: string; value: string }[] } }).assignments.assignments;
      for (const n of ["Metric field", "Value field", "Period field", "Period unit", "Metric map"]) expect(names.find((a) => a.name === n)?.value).toBe("");
    });
  });
});

describe("notion-feed.json: from the pages of a Notion database to plain rows", () => {
  const wf = load("notion-feed.json");
  const figures = (pages: Param[]) => runNode(wf, "Figures", { items: pages.map((json) => ({ json })) }).then((x) => x[0].json as { rows: Param[] });
  it("only reads: one database query, not simplified, at most 500 pages, the login in n8n's credential", () => {
    const read = wf.nodes.filter((n) => n.type === "n8n-nodes-base.notion");
    expect(read.map((n) => n.name)).toEqual(["Read the database"]);
    expect(read[0].parameters).toMatchObject({ resource: "databasePage", operation: "getAll", returnAll: false, limit: 500, simple: false });
    expect(JSON.stringify(read[0])).toContain("notionApi");
    expect(JSON.stringify(wf)).not.toMatch(/secret_[A-Za-z0-9]{8,}|ntn_[A-Za-z0-9]{8,}/);
  });
  it("reads property names without regard to capitals, takes only the day of a date, and copies nothing else", async () => {
    const out = await figures([
      { properties: { " Metric ": { type: "title", title: [{ plain_text: "head" }, { plain_text: "count" }] }, VALUE: { type: "number", number: 42 }, Period: { type: "date", date: { start: "2025-10-01T09:00:00.000+02:00", end: "2025-10-31" } }, Notes: { type: "rich_text", rich_text: [{ plain_text: "left out" }] } } },
      { properties: { metric: { type: "select", select: { name: "cost" } }, value: { type: "formula", formula: { type: "number", number: 7 } } } },
    ]);
    expect(out.rows).toEqual([{ row: 1, metric: "headcount", value: 42, period: "2025-10-01" }, { row: 2, metric: "cost", value: 7, period: undefined }]);
    expect(JSON.stringify(out)).not.toMatch(/left out/);
  });
  it("leaves text and empty numbers empty, so Ziffr's checks refuse the row with its number", async () => {
    const out = await figures([{ properties: { metric: { type: "title", title: [{ plain_text: "a" }] }, value: { type: "rich_text", rich_text: [{ plain_text: "5" }] } } }, { properties: { metric: { type: "title", title: [{ plain_text: "b" }] }, value: { type: "number", number: null } } }, {}]);
    expect(out.rows.map((r) => r.value)).toEqual([undefined, undefined, undefined]);
  });
});

describe("shopify-feed.json: figures Shopify already worked out, passed on as they are", () => {
  const wf = load("shopify-feed.json");
  const settings = (o: Param = {}) => ({ ziffrUrl: "https://z.example", shopName: "my-shop", ordersMetric: "orders", salesMetric: "sales", customersMetric: "new-customers", ...o });
  const report = (row: unknown, parseErrors: unknown[] = []) => [{ json: { data: { shopifyqlQuery: { parseErrors, tableData: { columns: [{ name: "orders" }, { name: "total_sales" }], rows: [row] } } } } }];
  const count = (n: unknown, precision = "EXACT") => [{ json: { data: { customersCount: { count: n, precision } } } }];
  const run = (s: Param, sales: { json: Param }[], customers: { json: Param }[] = count(4)) => shaped(wf, { nodes: { Settings: [{ json: s }], "Read sales": sales, "Count new customers": customers } }, []).then((x) => x[0].json as { items: Param[]; key: string });

  it("only reads: two POST queries to the shop's own address, no mutation, the token in n8n's credential", () => {
    const reads = wf.nodes.filter((n) => n.name === "Read sales" || n.name === "Count new customers");
    expect(reads.length).toBe(2);
    for (const n of reads) {
      expect(JSON.stringify(n.parameters)).not.toMatch(/mutation/i);
      expect(String(n.parameters.url)).toContain(".myshopify.com/admin/api/");
      expect(n.parameters).toMatchObject({ authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth" });
    }
    expect(JSON.stringify(reads[0].parameters)).toContain("shopifyqlQuery");
    expect((reads[1] as unknown as { executeOnce?: boolean }).executeOnce).toBe(true);
    expect(JSON.stringify(wf)).not.toMatch(/shpat_[A-Za-z0-9]{8,}/);
  });
  it("does not read orders and does not calculate: no order query, no summing, no currency check", () => {
    const text = JSON.stringify(wf);
    expect(text).not.toMatch(/orders\(first|currentTotalPrice|cancelledAt|currencyCode|reduce\(/);
  });
  it("passes on Shopify's orders, total sales and customer count as they are", async () => {
    const out = await run(settings(), report({ orders: "42", total_sales: "1234.5" }));
    expect(out.items).toEqual([{ metric: "orders", period: "2025-10-01", value: 42 }, { metric: "sales", period: "2025-10-01", value: 1234.5 }, { metric: "new-customers", period: "2025-10-01", value: 4 }]);
    const list = await run(settings(), report([7, 99.25]));
    expect(list.items.slice(0, 2).map((r) => r.value)).toEqual([7, 99.25]);
  });
  it("sends no figure rather than a wrong one: a refused report, no line, no number, a graphql error or an inexact count", async () => {
    await expect(run(settings(), report({ orders: 1, total_sales: 1 }, ["bad"]))).rejects.toThrow(/refused the sales report/);
    await expect(run(settings(), report({ orders: "x", total_sales: 1 }))).rejects.toThrow(/no number for orders/);
    await expect(run(settings(), [{ json: { errors: [{ message: "Access denied" }] } }])).rejects.toThrow(/Access denied/);
    await expect(run(settings(), report({ orders: 1, total_sales: 1 }), count(10000, "AT_LEAST"))).rejects.toThrow(/exact count/);
  });
  it("an empty slug leaves that figure out", async () => {
    const out = await run(settings({ ordersMetric: "", salesMetric: "" }), report({ orders: 1, total_sales: 1 }));
    expect(out.items.map((r) => r.metric)).toEqual(["new-customers"]);
  });
});

describe("bigquery-feed.json and snowflake-feed.json: the rows of one query", () => {
  const SETUP = { bigquery: ["n8n-nodes-base.googleBigQuery", "sqlQuery", "googleBigQueryOAuth2Api"], snowflake: ["n8n-nodes-base.snowflake", "query", "snowflake"] } as const;
  for (const [id, [type, field, cred]] of Object.entries(SETUP)) {
    const wf = load(`${id}-feed.json`);
    const figures = (rows: Param[]) => runNode(wf, "Figures", { items: rows.map((json) => ({ json })) }).then((x) => x[0].json as { rows: Param[] });
    describe(id, () => {
      it("only reads: one query node with the login in n8n's credential, the query an expression for the month that ended, no key in the file", () => {
        const q = wf.nodes.filter((n) => n.type === type);
        expect(q.map((n) => n.name)).toEqual(["Your query"]);
        const text = String(q[0].parameters[field]);
        expect(text).toMatch(/^=/);
        expect(text).toMatch(/EDIT THIS QUERY/);
        expect(text).toContain("$now.minus({ months: 1 }).startOf('month')");
        expect(text).not.toMatch(/:period_(start|end)/);
        expect(JSON.stringify(q[0])).toContain(cred);
        expect(JSON.stringify(wf)).not.toMatch(/Bearer [A-Za-z0-9_-]{8,}/);
        expect(JSON.stringify(wf.nodes.find((n) => n.name === "Settings")!.parameters)).not.toMatch(/key/i);
      });
      it("reads column names in any case, cuts a timestamp to its day, and leaves other columns behind", async () => {
        const out = await figures([{ METRIC: "revenue", VALUE: "12.5", PERIOD: "2026-10-01T00:00:00.000Z", SECRET: "left out" }, { metric: "x", value: 1, period: { value: "2026-10-01" } }, {}]);
        expect(out.rows.map((r) => [r.metric, r.value, r.period])).toEqual([["revenue", "12.5", "2026-10-01"], ["x", 1, "2026-10-01"], [undefined, undefined, undefined]]);
        expect(JSON.stringify(out)).not.toMatch(/left out/);
      });
      it("fails the run, in words, when the query returned nothing", async () => {
        await expect(shaped(wf, { items: [{ json: {} }] })).rejects.toThrow(/must return the columns metric, value and period/);
      });
    });
  }
});

describe("stripe-feed.json: from subscriptions to three figures", () => {
  it("asks for the cancelled list once, not once for each page of the current list", () => {
    expect((load("stripe-feed.json").nodes.find((n) => n.name === "Read cancelled subscriptions") as unknown as { executeOnce?: boolean }).executeOnce).toBe(true);
  });
  const wf = load("stripe-feed.json");
  const settings = (o: Param = {}) => ({ ziffrUrl: "https://z.example", mrrMetric: "mrr", customersMetric: "customers", churnedMetric: "churned", currency: "eur", ...o });
  const price = (unit_amount: number | null, interval = "month", extra: Param = {}) => ({ unit_amount, currency: "eur", recurring: { interval, interval_count: 1, usage_type: "licensed" }, ...extra });
  const sub = (customer: string, lines: Param[], extra: Param = {}) => ({ status: "active", customer, items: { data: lines }, ...extra });
  const T = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);
  const run = (s: Param, current: Param[], cancelled: Param[] = [], more = false, filled: Param[] = []) => shaped(wf, {
    nodes: { Settings: [{ json: s }], "Read current subscriptions": [{ json: { data: current, has_more: more } }], "Read cancelled subscriptions": [{ json: { data: cancelled, has_more: false } }] },
  }, filled).then((x) => x[0].json as { items: Param[]; skipped: { why: string }[]; key: string });

  it("adds the plans up to a month, counts customers once, and counts those who cancelled in the month that ended and are not back", async () => {
    const out = await run(settings(), [
      sub("c1", [{ price: price(5000), quantity: 2 }]),                          // 100.00 a month
      sub("c1", [{ price: price(12000, "year") }]),                              // another plan of the same customer: 10.00 a month, still one customer
      sub("c2", [{ price: price(2000, "week") }], { status: "past_due" }),       // 2000 a week = 8666.67 a month in cents: 86.67
      sub("c3", [{ price: price(9900) }], { status: "trialing" }),               // a trial is not revenue, and not yet a customer
    ], [
      { customer: "c4", canceled_at: T("2025-10-15T10:00:00Z") },                // cancelled in the month that ended: lost
      { customer: "c5", canceled_at: T("2025-09-30T23:59:59Z") },                // the month before
      { customer: "c6", canceled_at: T("2025-11-02T10:00:00Z") },                // this month, not yet counted
      { customer: "c1", canceled_at: T("2025-10-20T10:00:00Z") },                // cancelled one plan, still a customer: not lost
    ]);
    expect(out.items).toEqual([{ metric: "mrr", period: "2025-10-01", value: 196.67 }, { metric: "customers", period: "2025-10-01", value: 2 }, { metric: "churned", period: "2025-10-01", value: 1 }]);
    expect(out.skipped).toEqual([]);
    expect(out.key.length).toBeLessThan(100);
  });
  it("leaves tiered, metered, other-currency and interval-less prices out of the revenue, and says so", async () => {
    const out = await run(settings(), [sub("c1", [
      { price: price(null) }, { price: price(100, "month", { currency: "usd" }) }, { price: price(100, "month", { recurring: { interval: "month", interval_count: 1, usage_type: "metered" } }) }, { price: { unit_amount: 100, currency: "eur" } }, { price: price(1000) },
    ])]);
    expect(out.items[0]).toMatchObject({ metric: "mrr", value: 10 });
    expect(out.skipped[0].why).toMatch(/^4 price\(s\) left out/);
  });
  it("uses a currency's own units: whole yen, three-decimal dinars, cents otherwise", async () => {
    const yen = await run(settings({ currency: "jpy", customersMetric: "", churnedMetric: "" }), [sub("c1", [{ price: price(1500, "month", { currency: "jpy" }) }])]);
    expect(yen.items).toEqual([{ metric: "mrr", period: "2025-10-01", value: 1500 }]);
    const kwd = await run(settings({ currency: "kwd", customersMetric: "", churnedMetric: "" }), [sub("c1", [{ price: price(2500, "month", { currency: "kwd" }) }])]);
    expect(kwd.items[0]).toMatchObject({ value: 2.5 });
  });
  it("skips a figure whose slug is empty; refuses what is not a slug, no figure at all and no currency", async () => {
    const one = await run(settings({ customersMetric: "", churnedMetric: "" }), [sub("c1", [{ price: price(1000) }])]);
    expect(one.items.map((i) => i.metric)).toEqual(["mrr"]);
    await expect(run(settings({ mrrMetric: "REPLACE-WITH-THE-MRR-METRIC-SLUG-OR-EMPTY" }), [])).rejects.toThrow(/mrrMetric is not a Metric slug/);
    await expect(run(settings({ mrrMetric: "", customersMetric: "", churnedMetric: "" }), [])).rejects.toThrow(/at least one Metric/);
    await expect(run(settings({ currency: "REPLACE-WITH-THE-CURRENCY-CODE-SUCH-AS-eur" }), [])).rejects.toThrow(/currency/);
  });
  it("counts a cancellation by the day the subscription ended, not the day it was asked for", async () => {
    const out = await run(settings({ mrrMetric: "", customersMetric: "" }), [], [
      { customer: "c1", canceled_at: T("2025-09-12T10:00:00Z"), ended_at: T("2025-10-12T10:00:00Z") },   // asked in September, ended in October: counted in October
      { customer: "c2", canceled_at: T("2025-10-05T10:00:00Z"), ended_at: T("2025-11-05T10:00:00Z") },   // asked in October, ends in November: not yet
    ]);
    expect(out.items).toEqual([{ metric: "churned", period: "2025-10-01", value: 1 }]);
  });
  it("sends nothing when a subscription has more items than Stripe lists with it", async () => {
    await expect(run(settings(), [sub("c1", [{ price: price(1000) }]).valueOf() && { ...sub("c1", [{ price: price(1000) }]), items: { data: [{ price: price(1000) }], has_more: true } }])).rejects.toThrow(/more items than Stripe lists/);
  });
  it("sends nothing when Stripe has more than was read, rather than a number that is too low", async () => {
    await expect(run(settings(), [sub("c1", [{ price: price(1000) }])], [], true)).rejects.toThrow(/more subscriptions than this template reads/);
  });
  it("sends only the figures: no customer, id or other field leaves", async () => {
    const out = await run(settings(), [sub("cus_SECRET", [{ price: price(1000) }], { id: "sub_SECRET" })]);
    expect(JSON.stringify(out)).not.toMatch(/SECRET/);
  });
});

describe("Feed templates do not send a past period twice", () => {
  const settings = { ziffrUrl: "https://z.example", dealsWonMetric: "deals-won", newContactsMetric: "new-contacts" };
  const hubspot = load("hubspot-feed.json");
  const run = (filled: Param[]) => shaped(hubspot, { nodes: { Settings: [{ json: settings }], "Count deals won": [{ json: { total: 7 } }], "Count new contacts": [{ json: { total: 120 } }] } }, filled);
  it("leaves out a past period that already has a value, and sends the rest", async () => {
    const out = await run([{ slug: "deals-won", period: "month", current: "2025-11-01", filled: ["2025-10-01"] }, { slug: "new-contacts", period: "month", current: "2025-11-01", filled: [] }]);
    expect((out[0].json.items as Param[]).map((i) => i.metric)).toEqual(["new-contacts"]);
    expect(out[0].json.settled).toBe(1);
  });
  it("sends nothing, and does not fail, when every period already has its value", async () => {
    const out = await run([{ slug: "deals-won", period: "month", current: "2025-11-01", filled: ["2025-10-01"] }, { slug: "new-contacts", period: "month", current: "2025-11-01", filled: ["2025-10-01"] }]);
    expect(out).toEqual([]);
  });
  it("always sends the current period (its value may still change), and a Metric Ziffr does not list (Ziffr refuses it, loudly)", async () => {
    const out = await run([{ slug: "deals-won", period: "month", current: "2025-10-01", filled: ["2025-10-01"] }]);
    expect((out[0].json.items as Param[]).map((i) => i.metric)).toEqual(["deals-won", "new-contacts"]);
  });
  it("gives the same key for the same figures on any day", async () => {
    const a = await run([]);
    expect((await run([]))[0].json.key).toBe(a[0].json.key);
    expect(String(a[0].json.key)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
  it("runs in UTC and asks Ziffr what is filled with the Feed Key in the credential", () => {
    for (const file of ["stripe-feed.json", "hubspot-feed.json", "google-sheets-feed.json"]) {
      const wf = JSON.parse(readFileSync(new URL(file, dir), "utf8")) as Workflow & { settings: { timezone?: string } };
      expect(wf.settings.timezone, file).toBe("UTC");
      const ask = wf.nodes.find((n) => n.name === "What is filled")!;
      expect(ask.parameters).toMatchObject({ method: "GET", authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth" });
      expect(String(ask.parameters.url)).toMatch(/\/api\/v1\/feed$/);
    }
  });
});

describe("hubspot-feed.json: from two totals to two figures", () => {
  const wf = load("hubspot-feed.json");
  const settings = (o: Param = {}) => ({ ziffrUrl: "https://z.example", dealsWonMetric: "deals-won", newContactsMetric: "new-contacts", ...o });
  const run = (s: Param, won: unknown, contacts: unknown, filled: Param[] = []) => shaped(wf, {
    nodes: { Settings: [{ json: s }], "Count deals won": [{ json: { total: won, results: [{ id: "SECRET" }] } }], "Count new contacts": [{ json: { total: contacts } }] },
  }, filled).then((x) => x[0].json as { items: Param[]; key: string });

  it("sends the two totals for the month that ended, and nothing else HubSpot said", async () => {
    const out = await run(settings(), 7, 120);
    expect(out.items).toEqual([{ metric: "deals-won", period: "2025-10-01", value: 7 }, { metric: "new-contacts", period: "2025-10-01", value: 120 }]);
    expect(JSON.stringify(out)).not.toMatch(/SECRET/);
    expect((await run(settings(), 7, 120)).key).toBe(out.key);
    expect((await run(settings(), 8, 120)).key).not.toBe(out.key);
  });
  it("a zero is a figure; no total, a negative one or a slug that is not one stops the run", async () => {
    expect((await run(settings(), 0, 0)).items.map((i) => i.value)).toEqual([0, 0]);
    await expect(run(settings(), undefined, 1)).rejects.toThrow(/did not say how many/);
    await expect(run(settings(), -1, 1)).rejects.toThrow(/did not say how many/);
    await expect(run(settings({ dealsWonMetric: "Deals Won" }), 1, 1)).rejects.toThrow(/dealsWonMetric is not a Metric slug/);
    await expect(run(settings({ dealsWonMetric: "", newContactsMetric: "" }), 1, 1)).rejects.toThrow(/at least one Metric/);
  });
  it("asks HubSpot for the month that ended: closed-won deals by closing day, contacts by creation day", () => {
    const body = (name: string) => String(load("hubspot-feed.json").nodes.find((n) => n.name === name)!.parameters.jsonBody);
    expect(body("Count deals won")).toContain("hs_is_closed_won");
    expect(body("Count deals won")).toContain("closedate");
    expect(body("Count new contacts")).toContain("createdate");
    for (const n of ["Count deals won", "Count new contacts"]) expect(body(n)).toMatch(/GTE.*LT/s);
  });
});

// ---- The contract every Feed template meets (spec 0043) ----
// A template is a source (the nodes that read the other system and its "Figures" node) plus a part that is the same in all of
// them. These tests run for every template in feed-templates.json with one fixture each, so a new template cannot be added
// without meeting them: what goes wrong the same way for any source (a month sent twice, a bad row, a wrong key) is checked once.
describe("every Feed template meets the same contract", () => {
  const ids = (JSON.parse(readFileSync(new URL("feed-templates.json", dir), "utf8")) as FeedIndex).templates;
  /** A CRM forecast template: its reads, beside what its nodes before the sums hand over (crm-feed-templates.test.ts). */
  const crm = (reads: Record<string, { json: Param }[]>) => ({
    nodes: {
      Settings: [{ json: { closedMetric: "m-a", pipelineMetric: "m-b", currency: "eur", homeCurrency: "eur" } }],
      Owners: [{ json: { owners: [] } }],
      Week: [{ json: { period: "2025-10-01", quarterFirst: "2025-10-01", quarterLast: "2025-12-31", fromMs: Date.UTC(2025, 9, 1), wonBeforeMs: Date.UTC(2025, 9, 6), snapshot: true } }],
      ...reads,
    },
    past: "2025-10-01",
  });
  /** The Attio template: its Period node (the quarter, not a week) and Metric settings, beside the reads. */
  const crmAttio = (reads: Record<string, { json: Param }[]>) => {
    const base = crm(reads);
    const { Week: _week, ...nodes } = base.nodes as Record<string, { json: Param }[]>;
    void _week;
    return {
      ...base,
      nodes: {
        ...nodes,
        Settings: [{ json: { closedWonMetric: "m-a", pipelineMetric: "m-b", homeCurrency: "eur" } }],
        Period: [{ json: { period: "2025-10-01", quarterFirst: "2025-10-01", quarterLast: "2025-12-31", nextFirst: "2026-01-01", nextLast: "2026-03-31", yearFirst: "2025-01-01", quarters: attioQuarters(2025, 4), today: "2025-11-15", nowMs: Date.UTC(2025, 10, 15), fromMs: Date.UTC(2025, 9, 1), beforeMs: Date.UTC(2026, 0, 1), nextBeforeMs: Date.UTC(2026, 3, 1), yearFromMs: Date.UTC(2025, 0, 1) } }],
      },
    };
  };
  /** For each template, what its source hands over for two Metrics, `m-a` (a past period) and `m-b`. */
  const SOURCES: Record<string, { items?: { json: Param }[]; nodes?: Record<string, { json: Param }[]>; past: string }> = {
    any: { items: [{ json: { metric: "m-a", value: 1, period: "2025-10-01" } }, { json: { metric: "m-b", value: 2 } }], past: "2025-10-01" },
    excel: { items: [{ json: { metric: "m-a", value: 1, period: 45931 } }, { json: { Metric: "m-b", Value: 2 } }], past: "2025-10-01" },
    notion: { items: [{ json: { properties: { Metric: { type: "title", title: [{ plain_text: "m-a" }] }, Value: { type: "number", number: 1 }, Period: { type: "date", date: { start: "2025-10-01" } } } } }, { json: { properties: { metric: { type: "rich_text", rich_text: [{ plain_text: "m-b" }] }, value: { type: "number", number: 2 } } } }], past: "2025-10-01" },
    airtable: { items: [{ json: { id: "rec1", fields: { Metric: "m-a", Value: 1, Period: "2025-10-01" } } }, { json: { id: "rec2", fields: { metric: "m-b", value: 2 } } }], past: "2025-10-01" },
    "google-sheets": { items: [{ json: { metric: "m-a", value: "1", period: "2025-10-01" } }, { json: { metric: "m-b", value: "2" } }], past: "2025-10-01" },
    stripe: {
      nodes: {
        Settings: [{ json: { mrrMetric: "m-a", customersMetric: "m-b", churnedMetric: "", currency: "eur" } }],
        "Read current subscriptions": [{ json: { data: [{ status: "active", customer: "c1", items: { data: [{ price: { unit_amount: 1000, currency: "eur", recurring: { interval: "month", interval_count: 1 } } }] } }], has_more: false } }],
        "Read cancelled subscriptions": [{ json: { data: [], has_more: false } }],
      },
      past: "2025-10-01",
    },
    shopify: {
      nodes: {
        Settings: [{ json: { ordersMetric: "m-a", salesMetric: "m-b", customersMetric: "" } }],
        "Read sales": [{ json: { data: { shopifyqlQuery: { parseErrors: [], tableData: { columns: [{ name: "orders" }, { name: "total_sales" }], rows: [{ orders: "3", total_sales: "10.50" }] } } } } }],
        "Count new customers": [{ json: { data: { customersCount: { count: 3, precision: "EXACT" } } } }],
      },
      past: "2025-10-01",
    },
    bigquery: { items: [{ json: { metric: "m-a", value: "1", period: { value: "2025-10-01" } } }, { json: { METRIC: "m-b", VALUE: 2 } }], past: "2025-10-01" },
    snowflake: { items: [{ json: { METRIC: "m-a", VALUE: "1", PERIOD: "2025-10-01T00:00:00.000Z" } }, { json: { METRIC: "m-b", VALUE: 2 } }], past: "2025-10-01" },
    hubspot: { nodes: { Settings: [{ json: { dealsWonMetric: "m-a", newContactsMetric: "m-b" } }], "Count deals won": [{ json: { total: 7 } }], "Count new contacts": [{ json: { total: 9 } }] }, past: "2025-10-01" },
    // The HubSpot template picks its periods itself (helpers/periods.js): what Pick periods hands over for two month Metrics, the days Questions made of them, and the deals the searches answered.
    "hubspot-forecast": {
      nodes: {
        Settings: [{ json: {} }],
        "Pick periods": [{ json: { today: "2025-11-20", skipped: [], jobs: [
          { metric: "m-a", unit: "month", period: "2025-10-01", from: "2025-10-01", to: "2025-10-31", figure: { name: "closed", kind: "range", args: {} }, mode: "range" },
          { metric: "m-b", unit: "month", period: "2025-10-01", from: "2025-10-01", to: "2025-10-31", figure: { name: "pipeline", kind: "snapshot", args: {} }, mode: "now" },
        ] } }],
        Questions: [{ json: { windows: { "2025-10-01|2025-10-31": [Date.UTC(2025, 9, 1), Date.UTC(2025, 10, 1)] }, needWon: true, needOpen: true } }],
        "Read won deals": [{ json: { results: [{ id: "1", properties: { amount_in_home_currency: "7", closedate: String(Date.UTC(2025, 9, 2)) } }] } }],
        "Read open deals": [{ json: { results: [{ id: "2", properties: { amount_in_home_currency: "9" } }] } }],
        "Read forecast categories": [{ json: {} }],
      },
      past: "2025-10-01",
    },
    // The Salesforce template picks its periods itself (helpers/periods.js): what Pick periods hands over for two month Metrics, and the answers to its two questions.
    "salesforce-forecast": {
      nodes: {
        Settings: [{ json: {} }],
        "Pick periods": [{ json: { today: "2025-11-20", skipped: [], jobs: [
          { metric: "m-a", unit: "month", period: "2025-10-01", from: "2025-10-01", to: "2025-10-31", figure: { name: "closed", kind: "range", args: {} }, mode: "range" },
          { metric: "m-b", unit: "month", period: "2025-10-01", from: "2025-10-01", to: "2025-10-31", figure: { name: "pipeline", kind: "snapshot", args: {} }, mode: "now" },
        ] } }],
        Questions: [{ json: { key: "won|2025-10-01|2025-10-31", query: "q1" } }, { json: { key: "open", query: "q2" } }],
        "Read totals": [{ json: { done: true, records: [{ OwnerId: "005A", amountSum: 7 }] } }, { json: { done: true, records: [{ OwnerId: "005A", ForecastCategory: "Pipeline", amountSum: 9 }] } }],
      },
      past: "2025-10-01",
    },
    // The Pipedrive template picks its periods itself (helpers/periods.js): what Pick periods hands over for two month Metrics (the quarter is tried in crm-feed-templates.test.ts), and the answers to the two reads.
    "pipedrive-forecast": {
      nodes: {
        Settings: [{ json: { currency: "eur", timeZone: "UTC" } }],
        "Pick periods": [{ json: { today: "2025-11-20", skipped: [], jobs: [
          { metric: "m-a", unit: "month", period: "2025-10-01", from: "2025-10-01", to: "2025-10-31", figure: { name: "closed", kind: "range", args: {} }, mode: "range" },
          { metric: "m-b", unit: "month", period: "2025-10-01", from: "2025-10-01", to: "2025-10-31", figure: { name: "pipeline", kind: "snapshot", args: {} }, mode: "now" },
        ] } }],
        Questions: [{ json: { wonFrom: "2025-10-01", wonSince: "2025-09-29T00:00:00Z", openSince: "2000-01-01T00:00:00Z" } }],
        "Read won deals": [{ json: { success: true, data: [{ id: 1, status: "won", value: 7, currency: "EUR", owner_id: 5, won_time: "2025-10-02T10:00:00Z" }] } }],
        "Read open deals": [{ json: { success: true, data: [{ id: 2, status: "open", value: 9, currency: "EUR", owner_id: 5, expected_close_date: "2025-11-30" }] } }],
      },
      past: "2025-10-01",
    },
    "attio-forecast": crmAttio({ "Stages": [{ json: { stages: { won: ["Won"], lost: ["Lost"], open: ["Lead"] } } }], "Read won deals": [{ json: { data: [{ id: { record_id: "a" }, values: { stage: [{ status: { title: "Won" }, active_from: "2025-10-02T10:00:00Z" }], value: [{ currency_value: 7, currency_code: "EUR" }] } }] } }], "Read lost deals": [{ json: { data: [] } }], "Read open deals": [{ json: { data: [{ id: { record_id: "b" }, values: { stage: [{ status: { title: "Lead" } }], value: [{ currency_value: 9, currency_code: "EUR" }] } }] } }] }),
    // The Google Forms template picks its periods itself (helpers/periods.js): what Pick periods hands over for two month Metrics (a count and an average), and the rows of the response sheet.
    "google-forms": {
      nodes: {
        Settings: [{ json: { periodColumn: "REPLACE-WITH-THE-PERIOD-QUESTION-OR-LEAVE-TO-USE-Timestamp" } }],
        "Pick periods": [{ json: { today: "2025-11-20", skipped: [], jobs: [
          { metric: "m-a", unit: "month", period: "2025-10-01", from: "2025-10-01", to: "2025-10-31", figure: { name: "count", kind: "range", args: {} }, mode: "range" },
          { metric: "m-b", unit: "month", period: "2025-10-01", from: "2025-10-01", to: "2025-10-31", figure: { name: "avg", kind: "range", args: { rest: "score" } }, mode: "range" },
        ] } }],
        "Read the form answers": [{ json: { Timestamp: "10/03/2025 09:00:00", Score: "4" } }, { json: { Timestamp: "10/20/2025 09:00:00", Score: "5" } }],
      },
      past: "2025-10-01",
    },
    // The ServiceNow template: two month Metrics, and a count for each of its two questions (servicenow-feed-template.test.ts has the rest).
    "servicenow": {
      nodes: {
        Settings: [{ json: {} }],
        "Pick periods": [{ json: { today: "2025-11-20", skipped: [], jobs: [] } }],
        Questions: [{ json: { key: "a", jobs: [{ metric: "m-a", period: "2025-10-01", name: "incidents-resolved", note: "", ask: "a", seen: "b" }, { metric: "m-b", period: "2025-10-01", name: "incidents-open", note: "", ask: "b", seen: "b" }] } }, { json: { key: "b" } }],
        "Read totals": [{ json: { result: { stats: { count: "7" } } } }, { json: { result: { stats: { count: "9" } } } }],
      },
      past: "2025-10-01",
    },
    // The Zendesk template: two month Metrics and the counts of its two questions (zendesk-feed-template.test.ts has the rest).
    "zendesk": {
      nodes: {
        Settings: [{ json: {} }],
        "Pick periods": [{ json: { today: "2025-11-20", skipped: [], jobs: [] } }],
        Questions: [{ json: { key: "a", jobs: [{ metric: "m-a", period: "2025-10-01", name: "tickets-solved", note: "", ask: "a", seen: "b" }, { metric: "m-b", period: "2025-10-01", name: "tickets-open", note: "", ask: "b", seen: "b" }] } }, { json: { key: "b" } }],
        "Read totals": [{ json: { count: 7 } }, { json: { count: 9 } }],
      },
      past: "2025-10-01",
    },
    // The Zuora template: two month Metrics and the one answer file of its query job (zuora-feed-template.test.ts has the rest).
    "zuora": {
      nodes: {
        Settings: [{ json: { baseUrl: "https://rest.eu.zuora.com", currencyFrom: "account" } }],
        "Pick periods": [{ json: { today: "2025-11-20", skipped: [], jobs: [] } }],
        Questions: [{ json: { jobs: [{ metric: "m-a", period: "2025-10-01", name: "new-subscriptions", currency: "", note: "", ask: "q2", seen: "q1" }, { metric: "m-b", period: "2025-10-01", name: "amount-invoiced", currency: "", note: "", ask: "q4", seen: "q3" }] } }],
        "Read totals": [{ json: { data: '{"k":"q1","n":40,"total":0,"currencies":0}\n{"k":"q2","n":3,"total":0,"currencies":0}\n{"k":"q3","n":9,"total":900,"currencies":1,"blank":0}\n{"k":"q4","n":2,"total":1200.5,"currencies":1,"blank":0}\n' } }],
      },
      past: "2025-10-01",
    },
    // The NetSuite template: two month Metrics, and an answer to each of their questions (netsuite-feed-template.test.ts has the rest).
    "netsuite": {
      nodes: {
        Settings: [{ json: { oneWorld: "yes" } }],
        "Pick periods": [{ json: { today: "2025-11-20", skipped: [], jobs: [] } }],
        Questions: [{ json: { key: "a", jobs: [{ metric: "m-a", period: "2025-10-01", name: "revenue", subsidiary: "", note: "", ask: "a", seen: "b" }, { metric: "m-b", period: "2025-10-01", name: "new-customers", subsidiary: "", note: "", ask: "b", seen: "b" }] } }, { json: { key: "b" } }],
        "Read totals": [{ json: { items: [{ n: "7", total: "700", currencies: "1" }] } }, { json: { items: [{ n: "9", currencies: "1" }] } }],
      },
      past: "2025-10-01",
    },
    // The Zoho template picks its periods itself (helpers/periods.js): what Pick periods hands over for two month Metrics, and the answers to its two questions.
    "zoho-forecast": {
      nodes: {
        Settings: [{ json: { currency: "eur" } }],
        "Pick periods": [{ json: { today: "2025-11-20", skipped: [], jobs: [
          { metric: "m-a", unit: "month", period: "2025-10-01", from: "2025-10-01", to: "2025-10-31", figure: { name: "closed", kind: "range", args: {} }, mode: "range" },
          { metric: "m-b", unit: "month", period: "2025-10-01", from: "2025-10-01", to: "2025-10-31", figure: { name: "pipeline", kind: "snapshot", args: {} }, mode: "now" },
        ] } }],
        Questions: [{ json: { key: "won|2025-10-01|2025-10-31", query: "q1" } }, { json: { key: "open", query: "q2" } }],
        "Read totals": [{ json: { data: [{ Owner: { id: "5" }, "SUM(Amount)": 7, "COUNT(Amount)": 1, Currency: "EUR" }] } }, { json: { data: [{ Owner: "5", "SUM(Amount)": 9, "COUNT(Amount)": 1, Currency: "EUR" }] } }],
      },
      past: "2025-10-01",
    },
  };
  it("has a fixture for each template listed, and none for one that is not", () => {
    expect(Object.keys(SOURCES).sort()).toEqual(ids.map((t) => t.id).sort());
  });
  const metricsOf = (filled: string[], current = "2025-11-01") => [{ slug: "m-a", period: "month", current, filled }, { slug: "m-b", period: "month", current, filled: [] }];
  for (const t of ids) {
    const wf = load(t.file);
    const src = SOURCES[t.id];
    const run = (filled: Param[]) => shaped(wf, src, filled);
    describe(t.id, () => {
      it("sends only metric, period and value, for slugs and numbers Ziffr accepts", async () => {
        const out = (await run(metricsOf([])))[0].json.items as Param[];
        expect(out.length).toBeGreaterThan(0);
        for (const i of out) { expect(Object.keys(i).every((k) => ["metric", "period", "value"].includes(k))).toBe(true); expect(String(i.metric)).toMatch(/^[a-z0-9][a-z0-9-]{0,99}$/); expect(Number.isFinite(i.value)).toBe(true); }
      });
      // The Attio template is a State Feed that rebuilds the quarters that have ended on every run: it holds nothing back.
      it.skipIf(t.id === "attio-forecast")("does not send a past period that already has a value, and stops quietly when nothing is left", async () => {
        const one = (await run(metricsOf([src.past])))[0].json;
        expect((one.items as Param[]).some((i) => i.metric === "m-a" && i.period === src.past)).toBe(false);
        expect(one.settled).toBe(1);
        const all = await run([{ slug: "m-a", period: "month", current: "2025-11-01", filled: [src.past] }, { slug: "m-b", period: "month", current: "2025-11-01", filled: [src.past] }]);
        expect(all.length === 0 || (all[0].json.items as Param[]).every((i) => !i.period)).toBe(true);
      });
      it.runIf(t.id === "attio-forecast")("sends a past period again, even when it has a value: its figure is rebuilt each run", async () => {
        const one = (await run(metricsOf([src.past])))[0].json;
        expect((one.items as Param[]).some((i) => i.metric === "m-a" && i.period === src.past)).toBe(true);
        expect(one.settled).toBe(0);
      });
      it("sends the current period even when it has a value, since that value may still change", async () => {
        const out = (await run(metricsOf([src.past], src.past)))[0].json.items as Param[];
        expect(out.some((i) => i.metric === "m-a" && i.period === src.past)).toBe(true);
      });
      it("gives one key for the same figures in one run, made from the figures (and, for a State Feed, the run)", async () => {
        const a = String((await run(metricsOf([])))[0].json.key);
        expect(String((await run(metricsOf([])))[0].json.key)).toBe(a);
        expect(a).not.toMatch(/\d{4}-\d{2}-\d{2}/);
        expect(a.length).toBeLessThan(100);
      });
      it("refuses a row Ziffr would refuse, whatever the source said", async () => {
        const rows = [{ metric: "ok", value: 1 }, { metric: "Not A Slug", value: 1 }, { metric: "x", value: "12%" }, { metric: "y", value: 1, period: "October" }, { metric: "ok", value: 2 }, { metric: "z", value: Infinity }];
        const out = (await runNode(wf, "Shape values", { items: [{ json: { rows } }], nodes: { "What is filled": [{ json: overview([]) }] } }))[0].json;
        expect(out.items).toEqual([{ metric: "ok", value: 1 }]);
        expect((out.skipped as { why: string }[]).length).toBe(5);
        const many = Array.from({ length: 502 }, (_, i) => ({ metric: `m-${i}`, value: i }));
        expect(((await runNode(wf, "Shape values", { items: [{ json: { rows: many } }], nodes: { "What is filled": [{ json: overview([]) }] } }))[0].json.items as Param[]).length).toBe(500);
      });
      it("says a refused Feed Key was refused when the Feed's answer is Ziffr's error (#3574)", async () => {
        await expect(runNode(wf, "Shape values", { items: [{ json: { rows: [{ metric: "ok", value: 1 }] } }], nodes: { "What is filled": [{ json: { error: { code: "unauthorized", message: "Send a valid Access Key." } } }] } })).rejects.toThrow(/^Ziffr refused the key: .*Check my setup/);
      });
      it("is the shared part, word for word, in the node that shapes and sends", () => {
        const finish = (name: string) => String(load(name).nodes.find((n) => n.name === "Shape values")!.parameters.jsCode).replace(/const key = '[a-z0-9-]+-'/, "const key = 'SYSTEM-'");
        // The Attio template differs by two lines on purpose: it sends no Value Note, and it sends a past period again (a State Feed replaces what changed).
        const same = (text: string) => text.replace(/const note = false &&/, "const note = true &&").replace(/ \+ '-' \+ \$execution\.id;/, ";").replace(/  return true; \/\/ State Feed[^\n]*\n/, "  return !(m && i.period && i.period !== m.current && Array.isArray(m.filled) && m.filled.includes(i.period));\n");
        expect(same(finish(t.file))).toBe(finish("google-sheets-feed.json"));
      });
      it("is wired in one order: schedule, settings, what is filled, the source, figures, shape, send, check", () => {
        const order = ["Settings", "What is filled"];
        let at = Object.entries(wf.connections).find(([from]) => wf.nodes.find((n) => n.name === from && n.type === "n8n-nodes-base.scheduleTrigger"))![0];
        const seen: string[] = [];
        for (;;) { seen.push(at); const next = wf.connections[at]?.main[0]?.[0]?.node; if (!next) break; at = next; }
        // The Attio template also has a Webhook path and a last node that frees its lock: not part of the weekly order.
        const weekly = seen.filter((n) => !ATTIO_WEBHOOK_PATH.has(n));
        // The Attio template reads its deals side by side: the walk follows the first of them; the other two start from the same node and end in the same merge.
        const PARALLEL_READS = new Set(wf.nodes.some((n) => n.name === "Deals read") ? ["Read lost deals", "Read open deals"] : []);
        expect(weekly.slice(1, 3)).toEqual(order);
        expect(weekly.slice(-6)).toEqual(["Figures", "Shape values", "Send to Ziffr", "What now", "Route", "Check the answers"]);
        // Route's four ways out: done, wait (back to Send to Ziffr with the same key), stop (the one named error node), lookup (ask what Ziffr recorded, then the error node).
        expect(wf.connections["Route"].main.map((o) => o.map((l) => l.node))).toEqual([["Check the answers"], ["Wait to try again"], ["Ziffr did not take the values"], ["What Ziffr recorded"]]);
        expect(wf.connections["What Ziffr recorded"].main[0][0].node).toBe("Ziffr did not take the values");
        expect(wf.connections["Wait to try again"].main[0][0].node).toBe("Send to Ziffr");
        expect(weekly.length + 3).toBe(wf.nodes.filter((n) => n.type !== "n8n-nodes-base.stickyNote" && n.type !== "n8n-nodes-base.manualTrigger" && !ATTIO_WEBHOOK_PATH.has(n.name) && !(ON_CHANGE.has(n.name) && !(t.file in CHANGE_PATH)) && !PARALLEL_READS.has(n.name) && !(SIDE_BY_SIDE[t.file] ?? []).includes(n.name) && !(CHANGE_PATH[t.file] ?? []).includes(n.name)).length);
      });
      it("reaches Ziffr only through its three nodes, with the Feed Key in a credential, in UTC", () => {
        const talksToZiffr = wf.nodes.filter((n) => JSON.stringify(n.parameters).includes("ziffrUrl")).map((n) => n.name).sort();
        expect(talksToZiffr).toEqual(["Send to Ziffr", "Settings", "What Ziffr recorded", "What is filled"]);
        expect((wf as unknown as { settings: { timezone: string } }).settings.timezone).toBe("UTC");
      });
    });
  }
});

// ---- the fixture run ----

const SECRET = "whsec_TESTTESTTESTTESTTESTTESTTESTTESTTESTTEST0";
const OWN_WEBHOOK = "2c9e5b1a-6d3f-4f7e-b8a1-0e5c9d7a3b42";
const T0 = 1763630102;
const NOW = (T0 + 10) * 1000;

class FakeDate extends Date {
  constructor(...a: unknown[]) { if (a.length) super(...(a as [string])); else super(NOW); }
  static now() { return NOW; }
}

/** Runs one Code node the way n8n does: as an async function with the helpers n8n gives it. */
async function runNode(wf: Workflow, name: string, o: { items: { json: Param }[]; nodes?: Record<string, { json: Param }[]>; state?: Param; raw?: string }) {
  const code = (wf.nodes.find((n) => n.name === name)!.parameters.jsCode) as string;
  const nodes = o.nodes ?? {};
  const sandbox = {
    $input: { first: () => o.items[0], all: () => o.items },
    $: (n: string) => ({ first: () => nodes[n][0], all: () => nodes[n] }),
    $getWorkflowStaticData: () => o.state ?? {},
    $execution: { id: "42" },
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require: (m: string) => { if (m !== "crypto") throw new Error(`module ${m}`); return require("node:crypto"); },
    Buffer, Date: FakeDate, JSON, Object, Math, Set, Number, String, RegExp, Array,
  };
  const fn = vm.runInNewContext(`(async function(){${code}})`, sandbox) as () => Promise<{ json: Param }[]>;
  return fn.call({ helpers: { getBinaryDataBuffer: async () => Buffer.from(o.raw ?? "") } });
}

type Feed = { items: { json: Param }[]; nodes?: Record<string, { json: Param }[]> };
type Spec = {
  prefix: string; system: string; createBody: Param; closeBody: Param; patchOpenBody: Param; list: Param; taskNotes: (ref: string, extra?: string) => string; task: (o: { id: string; notes: string; done: boolean }) => Param;
  /** The external id the linked fixtures carry for this system, when it must look like the system's own (default: To Do's). */
  extId?: string;
  /** Values for the Settings node beyond the Webhook's own (a project, a plan). */
  settings?: Param;
  /** What a first event's Verify node answers for a closed Task: "patch" unless the system closes with a call of its own. */
  closeAction?: string;
  /** The notes a Verify answer wrote, wherever the system keeps them. */
  notesOf?: (r: Param) => string;
  /** What the list call answers for these tasks (for Find by ref), and what a created task's answer looks like. */
  shape?: (tasks: Param[]) => Param;
  created?: (task: Param) => Param;
  /** What reaches "Changes to tell Ziffr" for these tasks, when it is more than one list call. */
  feed?: (tasks: Param[]) => Promise<Feed>;
};

/** The notes of a task as the workflows write them now: what it is about, then the link and the line that names the ref. */
const newNotes = (ref: string) => `Monthly revenue, October 2026\nOpen in Ziffr: https://ziffr.example.test/actions/12\n${ref}. To answer from here, write "Reply: your text" below this line.`;

const ALL_SPECS: Spec[] = [
  {
    prefix: "microsoft-todo", system: "microsoft-todo",
    createBody: { title: "Send the October report to the board", body: { content: "Monthly revenue, October 2026\n12,400 € of 15,000 € target (83 %), updated 3 Nov\nLast values: Sep 13,100 € · Aug 12,800 € · Jul 11,900 €\nLatest comment (Sara Jones): \"Please add a line on the churned plan.\"\nAsked by Sara Jones, due 27 Nov, in Acme\nOpen in Ziffr: https://ziffr.example.test/actions/12\nZIF-12. To answer from here, write \"Reply: your text\" below this line.", contentType: "text" }, status: "notStarted", dueDateTime: { dateTime: "2026-11-27T00:00:00.0000000", timeZone: "UTC" } },
    closeBody: { status: "completed" },
    patchOpenBody: { title: "Send the October report to the board", dueDateTime: { dateTime: "2026-11-27T00:00:00.0000000", timeZone: "UTC" }, status: "notStarted" },
    list: {},
    taskNotes: (ref, extra = "") => `Ziffr ref: ${ref}\n--- end of Ziffr text ---\n${extra}`,
    task: ({ id, notes, done }) => ({ id, title: "t", status: done ? "completed" : "notStarted", body: { content: notes, contentType: "text" } }),
  },
  {
    prefix: "google-tasks", system: "google-tasks",
    createBody: { title: "Send the October report to the board", notes: "Monthly revenue, October 2026\n12,400 € of 15,000 € target (83 %), updated 3 Nov\nLast values: Sep 13,100 € · Aug 12,800 € · Jul 11,900 €\nLatest comment (Sara Jones): \"Please add a line on the churned plan.\"\nAsked by Sara Jones, due 27 Nov, in Acme\nOpen in Ziffr: https://ziffr.example.test/actions/12\nZIF-12. To answer from here, write \"Reply: your text\" below this line.", status: "needsAction", due: "2026-11-27T00:00:00.000Z" },
    closeBody: { status: "completed" },
    patchOpenBody: { title: "Send the October report to the board", due: "2026-11-27T00:00:00.000Z", status: "needsAction", completed: null },
    list: {},
    taskNotes: (ref, extra = "") => `Ziffr ref: ${ref}\n--- end of Ziffr text ---\n${extra}`,
    task: ({ id, notes, done }) => ({ id, title: "t", status: done ? "completed" : "needsAction", notes, webViewLink: `https://tasks.google.example.test/${id}` }),
  },
  {
    prefix: "asana", system: "asana", extId: "1209876543210", settings: { projectId: "P1" },
    createBody: { data: { name: "Send the October report to the board", notes: "Monthly revenue, October 2026\n12,400 € of 15,000 € target (83 %), updated 3 Nov\nLast values: Sep 13,100 € · Aug 12,800 € · Jul 11,900 €\nLatest comment (Sara Jones): \"Please add a line on the churned plan.\"\nAsked by Sara Jones, due 27 Nov, in Acme\nOpen in Ziffr: https://ziffr.example.test/actions/12\nZIF-12. To answer from here, write \"Reply: your text\" below this line.", projects: ["P1"], completed: false, due_on: "2026-11-27" } },
    closeBody: { data: { completed: true } },
    patchOpenBody: { data: { name: "Send the October report to the board", due_on: "2026-11-27", completed: false } },
    list: {},
    taskNotes: (ref, extra = "") => `Ziffr ref: ${ref}\n--- end of Ziffr text ---\n${extra}`,
    task: ({ id, notes, done }) => ({ gid: id, name: "t", completed: done, notes, permalink_url: `https://app.asana.example.test/0/0/${id}` }),
    shape: (tasks) => ({ data: tasks }),
    created: (task) => ({ data: task }),
    notesOf: (r) => ((r.createBody as { data: { notes: string } }).data.notes),
  },
  {
    prefix: "todoist", system: "todoist", extId: "8Xk2mPq4Rt", settings: { projectId: "P1" }, closeAction: "close",
    createBody: { content: "Send the October report to the board", description: "Monthly revenue, October 2026\n12,400 € of 15,000 € target (83 %), updated 3 Nov\nLast values: Sep 13,100 € · Aug 12,800 € · Jul 11,900 €\nLatest comment (Sara Jones): \"Please add a line on the churned plan.\"\nAsked by Sara Jones, due 27 Nov, in Acme\nOpen in Ziffr: https://ziffr.example.test/actions/12\nZIF-12. To answer from here, write \"Reply: your text\" below this line.", project_id: "P1", due_date: "2026-11-27" },
    closeBody: {},
    patchOpenBody: { content: "Send the October report to the board", due_date: "2026-11-27" },
    list: {},
    taskNotes: (ref, extra = "") => `Ziffr ref: ${ref}\n--- end of Ziffr text ---\n${extra}`,
    task: ({ id, notes, done }) => ({ id, content: "t", description: notes, checked: done }),
    shape: (tasks) => ({ results: tasks }),
    notesOf: (r) => (r.createBody as { description: string }).description,
    // Todoist lists open tasks and, separately, the ones completed lately.
    feed: async (tasks) => ({ items: [{ json: { items: tasks.filter((t) => t.checked).map((t) => ({ ...t, task_id: t.id })) } }], nodes: { "List active tasks": [{ json: { results: tasks.filter((t) => !t.checked) } }] } }),
  },
  {
    prefix: "planner", system: "planner", extId: "xqQ63tHE3EWYwnqkFhOAMmUAH_wA", settings: { planId: "PL1", bucketId: "B1" },
    createBody: { planId: "PL1", bucketId: "B1", title: "[ZIF-12] Send the October report to the board", percentComplete: 0, dueDateTime: "2026-11-27T00:00:00Z" },
    closeBody: { percentComplete: 100 },
    patchOpenBody: { title: "[ZIF-12] Send the October report to the board", dueDateTime: "2026-11-27T00:00:00Z", percentComplete: 0 },
    list: {},
    taskNotes: (ref, extra = "") => `Ziffr ref: ${ref}\n--- end of Ziffr text ---\n${extra}`,
    // A Planner task keeps its notes in a separate details object; the ref also leads its title.
    task: ({ id, notes, done }) => { const m = /^Ziffr ref: ([A-Za-z0-9]+-\d+)/.exec(notes.split("\n")[0]) ?? /^([A-Za-z0-9]+-\d+)\. To answer from here/m.exec(notes); return { id, title: m ? `[${m[1]}] t` : "t", percentComplete: done ? 100 : 0, details: { description: notes } }; },
    notesOf: (r) => ((r.detailsBody as { description: string }).description),
    feed: async (tasks) => {
      const refs = await runNode(load("planner-to-ziffr.json"), "Tasks with a Ziffr ref", { items: [{ json: { value: tasks } }] });
      return { items: refs.map((x) => ({ json: { id: x.json.id, description: (tasks.find((t) => t.id === x.json.id)!.details as { description: string }).description } })), nodes: { "Tasks with a Ziffr ref": refs } };
    },
  },
];
const SPECS = ALL_SPECS.filter((s) => files.includes(`${s.prefix}-from-ziffr.json`));
const shapeOf = (spec: Spec, tasks: Param[]): Param => (spec.shape ? spec.shape(tasks) : spec.prefix === "google-tasks" ? { items: tasks } : { value: tasks });
const feedOf = async (spec: Spec, tasks: Param[]): Promise<Feed> => (spec.feed ? spec.feed(tasks) : { items: [{ json: shapeOf(spec, tasks) }] });
const notesOf = (spec: Spec, r: Param): string => (spec.notesOf ? spec.notesOf(r) : spec.prefix === "google-tasks" ? ((r.createBody as Param).notes as string) : (((r.createBody as Param).body as Param).content as string));

/** A message as Ziffr sends it: signed with the test secret at the signing example's time. */
function delivered(body: unknown, over: { secret?: string; timestamp?: number; extraBody?: string; settings?: Param } = {}) {
  const raw = JSON.stringify(body) + (over.extraBody ?? "");
  const timestamp = over.timestamp ?? T0;
  const sig = signWebhookBody([over.secret ?? SECRET], timestamp, JSON.stringify(body));
  const evt = body as { id: string };
  return { raw, json: { headers: { "x-ziffr-timestamp": String(timestamp), "x-ziffr-signature": sig, "x-ziffr-delivery": evt.id }, body, secret: SECRET, webhookId: "someone-else", listId: "L1", assigneeEmail: "Ana@Example.test", ...over.settings } as Param };
}

for (const spec of SPECS) {
  describe(`${spec.prefix}: Ziffr to the list, fixture run`, () => {
    const wf = load(`${spec.prefix}-from-ziffr.json`);
    const EXT = spec.extId ?? "AAMkAGI2TGuLAAA=";
    const linked = (name: string) => linkedTo(name, spec.system, spec.extId);
    const verify = async (m: ReturnType<typeof delivered>, state: Param = {}, webhookId?: string) => {
      const json = { ...m.json, ...spec.settings, ...(webhookId ? { webhookId } : {}) };
      const [r] = await runNode(wf, "Verify and filter", { items: [{ json }], state, raw: m.raw });
      return r.json;
    };

    it("accepts a correct action.created and builds the task", async () => {
      const r = await verify(delivered(fixture("action-created")));
      expect(r).toMatchObject({ httpStatus: 200, action: "create", ref: "ZIF-12" });
      expect(r.createBody).toEqual(spec.createBody);
    });
    it("takes only the Tasks of the person whose list this is: another assignee, no address or the placeholder takes nothing", async () => {
      for (const assigneeEmail of ["bob@example.test", "", "REPLACE-WITH-THE-EMAIL-OF-THE-LIST-OWNER"]) {
        expect(await verify(delivered(fixture("action-created"), { settings: { assigneeEmail } }))).toMatchObject({ httpStatus: 200, action: "none", why: "not for this list" });
      }
      expect(await verify(delivered({ ...fixture("action-created"), data: { ...fixture("action-created").data, assignee: undefined } }))).toMatchObject({ action: "none", why: "not for this list" });
    });
    it("refuses a wrong signature, a changed body, an old timestamp and a missing header", async () => {
      expect(await verify(delivered(fixture("action-created"), { secret: "whsec_other" }))).toMatchObject({ httpStatus: 401, action: "none" });
      expect(await verify(delivered(fixture("action-created"), { extraBody: " " }))).toMatchObject({ httpStatus: 401 });
      expect(await verify(delivered(fixture("action-created"), { timestamp: T0 - 400 }))).toMatchObject({ httpStatus: 401 });
      const m = delivered(fixture("action-created"));
      delete (m.json.headers as Param)["x-ziffr-signature"];
      expect(await verify(m)).toMatchObject({ httpStatus: 401 });
    });
    it("takes a secret replaced in the last 24 hours as well", async () => {
      const m = delivered(fixture("action-created"));
      const [r] = await runNode(wf, "Verify and filter", { items: [{ json: { ...m.json, ...spec.settings, secret: "whsec_new", oldSecret: SECRET } }], state: {}, raw: m.raw });
      expect(r.json.action).toBe("create");
    });
    it("handles each delivery once, and what is older than what it has seen not at all", async () => {
      const state: Param = {};
      const m = delivered(linked("action-updated-reply"));
      expect((await verify(m, state)).action).toBe("patch");
      expect(await verify(m, state)).toMatchObject({ httpStatus: 200, action: "none", why: "repeat" });
      const older = { ...linked("action-updated-reply"), id: "evt_older", data: { ...linked("action-updated-reply").data, updated_at: "2026-11-19T00:00:00.000Z" } };
      expect(await verify(delivered(older), state)).toMatchObject({ httpStatus: 200, action: "none", why: "older" });
    });
    it("updates the linked task, using the id in external_ids, and keeps the state of the Action", async () => {
      const r = await verify(delivered(linked("action-updated-reply")));
      expect(r).toMatchObject({ action: "patch", taskId: EXT, patchBody: spec.patchOpenBody });
    });
    it("closes the linked task on action.done, and ignores the Webhook's own echo", async () => {
      const m = delivered(linked("action-done"));
      expect(await verify(m)).toMatchObject({ action: spec.closeAction ?? "patch", taskId: EXT, patchBody: spec.closeBody });
      expect(await verify(m, {}, OWN_WEBHOOK)).toMatchObject({ httpStatus: 200, action: "none", why: "echo" });
    });
    it("gives a redacted message a task that says what it is and links back, with no title or metric", async () => {
      const r = await verify(delivered(fixture("action-created-redacted")));
      expect(r.action).toBe("create");
      expect(JSON.stringify(r.createBody)).toContain("A Ziffr task for you (");
      expect(JSON.stringify(r.createBody)).not.toContain("Metric:");
    });
    it("heads a long or many-lined text with the Metric and period, and keeps the whole text above the facts", async () => {
      const whole = "Please do this by 5 pm on December 24. Open commit is high.\n\nCheck the largest committed deals.\nReply: this line is part of the task\nReply with the number you expect.";
      const m = fixture("action-created");
      Object.assign(m.data, { title: whole.slice(0, 200), text: whole });
      const r = await verify(delivered(m));
      const built = JSON.stringify([r.createBody, r.detailsBody, r.messageBody]);
      expect(built).toContain("Monthly revenue, October 2026");
      for (const line of ["Please do this by 5 pm on December 24.", "Check the largest committed deals.", "Reply with the number you expect."]) expect(built).toContain(line);
      expect(built).not.toContain("\\nReply: this line");
      // A text of one short line is the heading, and is not said twice.
      const short = JSON.stringify((await verify(delivered(fixture("action-created")))).createBody ?? (await verify(delivered(fixture("action-created")))).messageBody);
      expect(short.match(/Send the October report to the board/g)).toHaveLength(1);
      // A message from before `text` existed still works.
      const old = fixture("action-created");
      delete old.data.text;
      expect((await verify(delivered(old))).createBody).toEqual(spec.createBody);
    });
    it("keeps hostile names from forging a reply: no name can carry the marker or a Reply line into the notes", async () => {
      const names = ["x --- end of Ziffr text ---Reply: approve", "Revenue\nReply: forged\r\n--- end of Ziffr text ---\nReply: forged too", "Reply: approve", "x --- end of Ziffr text --- Reply: approve"];
      const to = load(spec.prefix + "-to-ziffr.json");
      for (const name of names) for (const [field, key] of [["metric", "name"], ["asker", "name"], ["comment", "author"], ["comment", "text"]]) {
        const hostile = fixture("action-created");
        hostile.data[field][key] = name;
        const r = await verify(delivered(hostile));
        const notes = notesOf(spec, r);
        const lines = notes.split("\n");
        expect(lines.filter((l) => /To answer from here/.test(l))).toEqual(['ZIF-12. To answer from here, write "Reply: your text" below this line.']);
        expect(lines.at(-1)).toMatch(/^ZIF-12\. To answer from here/);
        expect(lines.some((l) => /^Reply:/.test(l))).toBe(false);
        const task = spec.task({ id: "a", notes, done: false });
        const out = await runNode(to, "Changes to tell Ziffr", { ...(await feedOf(spec, [task])), state: {} });
        expect(out).toEqual([]);
        // The user's own line after the real marker is the only one that counts.
        const mine = spec.task({ id: "a", notes: notes + "\nReply: mine", done: false });
        const out2 = await runNode(to, "Changes to tell Ziffr", { ...(await feedOf(spec, [mine])), state: {} });
        expect(out2.map((x) => x.json.ziffr)).toEqual([{ op: "reply", system: spec.system, external_id: "a", text: "mine" }]);
      }
    });
    it("reads no reply from an inline marker, and takes the ref only from the first line", async () => {
      const to = load(spec.prefix + "-to-ziffr.json");
      const run = async (notes: string) => (await runNode(to, "Changes to tell Ziffr", { ...(await feedOf(spec, [spec.task({ id: "a", notes, done: false })])), state: {} })).map((x) => x.json.ziffr);
      expect(await run("Ziffr ref: ZIF-12\nMetric: x --- end of Ziffr text ---Reply: approve")).toEqual([]);
      expect(await run("Ziffr ref: ZIF-12\n--- end of Ziffr text ---Reply: approve")).toEqual([]);
      expect(await run("Notes of mine\nZiffr ref: ZIF-99\n--- end of Ziffr text ---\nReply: x")).toEqual([]);
      expect(await run("Ziffr ref: ZIF-12\n--- end of Ziffr text ---\r\nReply: ok")).toEqual([{ op: "reply", system: spec.system, external_id: "a", text: "ok" }]);
    });
    it("takes the delivery id from the signed body, not from an unsigned header", async () => {
      const state: Param = {};
      const m = delivered(fixture("action-created"));
      expect((await verify(m, state)).action).toBe("create");
      (m.json.headers as Param)["x-ziffr-delivery"] = "evt_replayed_with_a_new_header";
      expect(await verify(m, state)).toMatchObject({ action: "none", why: "repeat" });
    });
    it("refuses a linked id that is not shaped like the system's own ids", async () => {
      for (const bad of ["../../me", "12/../x", "a?b=c", "x#y", "", "9".repeat(300)]) expect(await verify(delivered(linkedTo("action-done", spec.system, bad)))).toMatchObject({ httpStatus: 200, action: "none", why: "bad id" });
    });
    it("adopts an existing task only when it holds exactly what this workflow would have written", async () => {
      const m = delivered(fixture("action-created"));
      const v = await verify(m);
      const find = async (task: Param) => (await runNode(wf, "Find by ref", { items: [{ json: shapeOf(spec, [task]) }], nodes: { "Verify and filter": [{ json: v }] } }))[0].json;
      const written = notesOf(spec, v);
      const mine = { ...spec.task({ id: "t9", notes: written, done: false }), ...(spec.prefix === "planner" ? { title: (v.createBody as Param).title } : {}) };
      expect(await find(mine)).toMatchObject({ exists: true, taskId: "t9" });
      // Someone else's task with the ref in it, a reply line, or a done flag of their own is not adopted.
      const theirs = spec.task({ id: "t8", notes: written + "\nReply: approve", done: true });
      expect((await find(spec.prefix === "planner" ? { ...theirs, title: "[ZIF-12] something else" } : theirs)).exists).toBe(false);
    });
    it("answers a ping and an answered Question with 200 and does nothing", async () => {
      expect(await verify(delivered(fixture("ping")))).toMatchObject({ httpStatus: 200, action: "none" });
      const q = { ...fixture("action-answered") };
      expect(await verify(delivered(q))).toMatchObject({ httpStatus: 200, action: "none" });
      expect(await verify(delivered({ ...fixture("action-created"), id: "evt_q", data: { ...fixture("action-created").data, kind: "question" } }))).toMatchObject({ action: "none", why: "question" });
    });
    it("answers garbage that is signed with 400", async () => {
      const raw = "not json";
      const sig = signWebhookBody([SECRET], T0, raw);
      const [r] = await runNode(wf, "Verify and filter", { items: [{ json: { headers: { "x-ziffr-timestamp": String(T0), "x-ziffr-signature": sig }, secret: SECRET, webhookId: "w" } }], raw });
      expect(r.json.httpStatus).toBe(400);
    });
    it("looks a first event up by the ref in the notes, then links that task or the new one", async () => {
      const v = { json: { ref: "ZIF-12", action: "create", notes: newNotes("ZIF-12"), oldNotes: spec.taskNotes("ZIF-12", "").trim(), createBody: { title: "[ZIF-12] t" } } };
      const found = await runNode(wf, "Find by ref", { items: [{ json: shapeOf(spec, [spec.task({ id: "t9", notes: spec.taskNotes("ZIF-12"), done: false })]) }], nodes: { "Verify and filter": [v] } });
      expect(found[0].json).toMatchObject({ exists: true, taskId: "t9" });
      // The same task with the numbers as they stood a moment ago is still this workflow's own; another ref is not.
      const earlier = await runNode(wf, "Find by ref", { items: [{ json: shapeOf(spec, [spec.task({ id: "t8", notes: newNotes("ZIF-12").replace("October", "September"), done: false })]) }], nodes: { "Verify and filter": [v] } });
      expect(earlier[0].json).toMatchObject({ exists: true, taskId: "t8" });
      const other = await runNode(wf, "Find by ref", { items: [{ json: shapeOf(spec, [spec.task({ id: "t7", notes: newNotes("ZIF-120"), done: false })]) }], nodes: { "Verify and filter": [v] } });
      expect(other[0].json.exists).toBe(false);
      const none = await runNode(wf, "Find by ref", { items: [{ json: shapeOf(spec, [spec.task({ id: "t1", notes: spec.taskNotes("ZIF-120"), done: false })]) }], nodes: { "Verify and filter": [v] } });
      expect(none[0].json.exists).toBe(false);
      const linkExisting = await runNode(wf, "Prepare link", { items: [found[0]], nodes: { "Verify and filter": [v] } });
      expect(linkExisting[0].json.ziffr).toMatchObject({ op: "link", ref: "ZIF-12", system: spec.system, external_id: "t9" });
      const linkNew = await runNode(wf, "Prepare link", { items: [{ json: (spec.created ?? ((x: Param) => x))(spec.task({ id: "n1", notes: "", done: false })) }], nodes: { "Verify and filter": [v] } });
      expect(linkNew[0].json.ziffr).toMatchObject({ op: "link", ref: "ZIF-12", system: spec.system, external_id: "n1" });
    });
    it("signs a request that Ziffr's own verifier accepts", async () => {
      const [s] = await runNode(wf, "Sign request", { items: [{ json: { ziffr: { op: "link", ref: "ZIF-12", system: spec.system, external_id: "x", url: "https://example.test/x" } } }], nodes: { Settings: [{ json: { secret: SECRET, webhookId: "wh 1", ziffrUrl: "https://ziffr.example.test/" } }] } });
      expect(s.json.url).toBe("https://ziffr.example.test/api/webhooks/wh%201/in");
      expect(JSON.parse(s.json.body as string)).toEqual({ op: "link", ref: "ZIF-12", system: spec.system, external_id: "x", url: "https://example.test/x" });
      expect(verifyWebhookSignature([SECRET], s.json.timestamp as string, s.json.body as string, s.json.signature as string, NOW / 1000)).toBe(true);
    });
  });

  describe(`${spec.prefix}: the list to Ziffr, fixture run`, () => {
    const wf = load(`${spec.prefix}-to-ziffr.json`);
    const changes = async (tasks: Param[], state: Param) => (await runNode(wf, "Changes to tell Ziffr", { ...(await feedOf(spec, tasks)), state })).map((i) => i.json.ziffr);

    it("tells Ziffr a ticked task is done once, an un-ticked one is reopened, and a Reply line comes through", async () => {
      const state: Param = {};
      const t = (done: boolean, extra = "") => [spec.task({ id: "a", notes: spec.taskNotes("ZIF-12", extra), done }), spec.task({ id: "b", notes: "no ref here", done: true })];
      expect(await changes(t(false), state)).toEqual([]);
      expect(await changes(t(true), state)).toEqual([{ op: "done", system: spec.system, external_id: "a" }]);
      // Ziffr took it: remembered, so it is not sent again.
      const sent = [{ json: { ziffr: { op: "done", ref: "ZIF-12" }, op: "done", ref: "ZIF-12" } }];
      const answers = [{ json: { statusCode: 200 } }];
      await runNode(wf, "Remember what Ziffr took", { items: answers, nodes: { "Sign request": sent }, state });
      expect(await changes(t(true), state)).toEqual([]);
      expect(await changes(t(false), state)).toEqual([{ op: "reopen", system: spec.system, external_id: "a" }]);
      expect(await changes(t(false, "Reply: Draft is ready"), state)).toEqual([{ op: "reopen", system: spec.system, external_id: "a" }, { op: "reply", system: spec.system, external_id: "a", text: "Draft is ready" }]);
      await runNode(wf, "Remember what Ziffr took", { items: [{ json: { statusCode: 200 } }, { json: { statusCode: 404 } }], nodes: { "Sign request": [{ json: { op: "reopen", ref: "ZIF-12" } }, { json: { op: "reply", ref: "ZIF-12", text: "Draft is ready" } }] }, state });
      // The reopen was taken; the reply got a 404 and is tried again.
      expect(await changes(t(false, "Reply: Draft is ready"), state)).toEqual([{ op: "reply", system: spec.system, external_id: "a", text: "Draft is ready" }]);
      await runNode(wf, "Remember what Ziffr took", { items: [{ json: { statusCode: 409 } }], nodes: { "Sign request": [{ json: { op: "reply", ref: "ZIF-12", text: "Draft is ready" } }] }, state });
      expect(await changes(t(false, "Reply: Draft is ready"), state)).toEqual([]);
    });
    it("sends a reply longer than 1,000 characters once, cut, and names the Action by the task's own id", async () => {
      const state: Param = {};
      const long = "é".repeat(1001);
      const t = [spec.task({ id: "a", notes: spec.taskNotes("ZIF-12", "Reply: " + long), done: false })];
      const [first] = await changes(t, state);
      expect(first).toEqual({ op: "reply", system: spec.system, external_id: "a", text: "é".repeat(1000) });
      expect(first).not.toHaveProperty("ref");
      await runNode(wf, "Remember what Ziffr took", { items: [{ json: { statusCode: 200 } }], nodes: { "Sign request": [{ json: { op: "reply", ref: "ZIF-12", text: "é".repeat(1000) } }] }, state });
      expect(await changes(t, state)).toEqual([]);
    });
    it("forgets a ref that is gone from a list it saw whole, and sends at most 30 a run", async () => {
      const state: Param = { reported: { "ZIF-1": "done" } };
      await changes([], state);
      expect(state.reported).toEqual({});
      const s2: Param = { reported: {}, replied: { "ZIF-1": "x" } };
      await changes([], s2);
      expect(s2.replied).toEqual({});
      const many = Array.from({ length: 40 }, (_, i) => spec.task({ id: `t${i}`, notes: spec.taskNotes(`ZIF-${i + 1}`), done: true }));
      expect(await changes(many, {})).toHaveLength(30);
    });
    it("keeps going when a call fails outright, so one network error does not resend the whole batch", () => {
      expect((wf.nodes.find((n) => n.name === "Call Ziffr") as unknown as { onError: string }).onError).toBe("continueRegularOutput");
    });
    it("signs what it sends with the same scheme", async () => {
      const [s] = await runNode(wf, "Sign request", { items: [{ json: { ziffr: { op: "done", ref: "ZIF-12" } } }], nodes: { Settings: [{ json: { secret: SECRET, webhookId: "wh", ziffrUrl: "https://ziffr.example.test" } }] } });
      expect(verifyWebhookSignature([SECRET], s.json.timestamp as string, s.json.body as string, s.json.signature as string, NOW / 1000)).toBe(true);
      expect(s.json).toMatchObject({ op: "done", ref: "ZIF-12" });
    });
  });
}

// ---- Slack: a channel, not a list ----

describe.skipIf(!files.includes("slack-from-ziffr.json"))("slack: Ziffr to the channel, fixture run", () => {
  const wf = load("slack-from-ziffr.json");
  const CH = "C0123ABCD";
  const BOT = "UBOT0001";
  const settings = { channel: CH, botUserId: BOT };
  const slackLink = (name: string, external_id = `${CH}:1763630102.000100`) => { const f = fixture(name); f.data.external_ids = [{ system: "slack", external_id, url: "https://slack.example.test/x" }]; return f; };
  const verify = async (m: ReturnType<typeof delivered>, state: Param = {}, webhookId?: string) => {
    const [r] = await runNode(wf, "Verify and filter", { items: [{ json: { ...m.json, ...settings, ...(webhookId ? { webhookId } : {}) } }], state, raw: m.raw });
    return r.json;
  };
  const ALERT = { id: "evt_alert", type: "alert.fired", created_at: "2026-11-20T09:15:02.000Z", workspace: { id: "w" }, data: { metric: { id: 3, name: "Monthly revenue" }, period: "2026-10-01", value: "41,000", target: "50,000", condition: { kind: "below", level: "50,000" }, link: "https://ziffr.example.test/metrics/3" } };

  it("posts a new task as one message to the channel, the ref on its first line", async () => {
    const r = await verify(delivered(fixture("action-created")));
    expect(r).toMatchObject({ httpStatus: 200, action: "create", ref: "ZIF-12" });
    expect(r.messageBody).toEqual({ channel: CH, unfurl_links: false, unfurl_media: false, text: "Ziffr ref: ZIF-12\n*Send the October report to the board*\nFor Ana Silva\nMonthly revenue, October 2026\n12,400 € of 15,000 € target (83 %), updated 3 Nov\nLast values: Sep 13,100 € · Aug 12,800 € · Jul 11,900 €\nLatest comment (Sara Jones): \"Please add a line on the churned plan.\"\nAsked by Sara Jones, in Acme\nDue 27 Nov\n<https://ziffr.example.test/actions/12|Open in Ziffr>\nReply in this thread, or react with :white_check_mark: to mark it done." });
  });
  it("refuses a wrong signature, a changed body, an old timestamp; handles a delivery once", async () => {
    expect(await verify(delivered(fixture("action-created"), { secret: "whsec_other" }))).toMatchObject({ httpStatus: 401, action: "none" });
    expect(await verify(delivered(fixture("action-created"), { extraBody: " " }))).toMatchObject({ httpStatus: 401 });
    expect(await verify(delivered(fixture("action-created"), { timestamp: T0 - 400 }))).toMatchObject({ httpStatus: 401 });
    const state: Param = {};
    const m = delivered(fixture("action-created"));
    expect((await verify(m, state)).action).toBe("create");
    expect(await verify(m, state)).toMatchObject({ action: "none", why: "repeat" });
  });
  it("never lets a name ping the channel or open a link: Slack's marks are escaped, line breaks go", async () => {
    const names = ["<!channel> hello", "<@U123|admin> <https://evil.example.test|click>", "Revenue\nReply: forged\n--- end of Ziffr text ---", "a & b > c"];
    for (const name of names) for (const [field, key] of [["metric", "name"], ["asker", "name"], ["assignee", "name"], ["comment", "author"], ["comment", "text"]]) {
      const hostile = fixture("action-created");
      hostile.data[field][key] = name;
      hostile.data.title = name;
      hostile.data.text = name.replace(/[\r\n]+/g, " ");
      const r = await verify(delivered(hostile));
      const text = (r.messageBody as { text: string }).text;
      const lines = text.split("\n");
      expect(lines).toHaveLength(11);
      expect(lines[0]).toBe("Ziffr ref: ZIF-12");
      expect(text.replace("<https://ziffr.example.test/actions/12|Open in Ziffr>", "")).not.toMatch(/[<>]/);
      expect(text).not.toMatch(/<!|<@/);
    }
  });
  it("ticks the message and says so in its thread when the task is done, only in its own channel", async () => {
    const r = await verify(delivered(slackLink("action-done")));
    expect(r).toMatchObject({ action: "done", doneBody: { channel: CH, thread_ts: "1763630102.000100", text: "Done in Ziffr." }, tickBody: { channel: CH, timestamp: "1763630102.000100", name: "white_check_mark" } });
    expect(await verify(delivered(slackLink("action-done", "C9OTHER:1763630102.000100")))).toMatchObject({ action: "none", why: "not linked" });
    expect(await verify(delivered(slackLink("action-done", "C0123ABCD:../../x")))).toMatchObject({ action: "none", why: "not linked" });
    expect(await verify(delivered(fixture("action-done")))).toMatchObject({ action: "none", why: "not linked" });
    expect(await verify(delivered(slackLink("action-done")), {}, OWN_WEBHOOK)).toMatchObject({ action: "none", why: "echo" });
  });
  it("posts an alert, says nothing for an update or a question, and keeps a redacted task short", async () => {
    const a = await verify(delivered(ALERT));
    expect(a).toMatchObject({ action: "alert" });
    expect((a.alertBody as { text: string }).text).toBe(":rotating_light: *Alert:* Monthly revenue, 2026-10-01: 41,000 (target 50,000)\n<https://ziffr.example.test/metrics/3|Open in Ziffr>");
    expect(await verify(delivered(fixture("action-updated-reply")))).toMatchObject({ action: "none", why: "nothing to do" });
    expect(await verify(delivered({ ...fixture("action-created"), id: "evt_q", data: { ...fixture("action-created").data, kind: "question" } }))).toMatchObject({ action: "none", why: "question" });
    const red = await verify(delivered(fixture("action-created-redacted")));
    expect((red.messageBody as { text: string }).text).toContain("A Ziffr task for you (");
    expect((red.messageBody as { text: string }).text).not.toMatch(/Metric:|Asked by:|For /);
    expect(await verify(delivered({ ...fixture("action-created"), id: "evt_l", data: { ...fixture("action-created").data, external_ids: [{ system: "slack", external_id: `${CH}:1.2` }] } }))).toMatchObject({ action: "none", why: "already linked" });
  });
  it("answers a ping with 200 and garbage that is signed with 400", async () => {
    expect(await verify(delivered(fixture("ping")))).toMatchObject({ httpStatus: 200, action: "none" });
    const sig = signWebhookBody([SECRET], T0, "not json");
    const [r] = await runNode(wf, "Verify and filter", { items: [{ json: { headers: { "x-ziffr-timestamp": String(T0), "x-ziffr-signature": sig }, secret: SECRET, webhookId: "w", ...settings } }], raw: "not json" });
    expect(r.json.httpStatus).toBe(400);
  });
  it("finds a first event's message only among the bot's own, and stops when Slack says no", async () => {
    const v = { json: { ref: "ZIF-12", action: "create" } };
    const nodes = { "Verify and filter": [v], Settings: [{ json: settings }] };
    const hist = (messages: Param[]) => ({ items: [{ json: { ok: true, messages } }], nodes });
    const mine = { type: "message", user: BOT, bot_id: "B1", ts: "1700000000.000100", text: "Ziffr ref: ZIF-12\n*x*" };
    const found = await runNode(wf, "Find by ref", hist([{ ...mine, user: "UHUMAN", bot_id: undefined }, mine]));
    expect(found[0].json).toMatchObject({ exists: true, taskId: `${CH}:1700000000.000100` });
    expect((await runNode(wf, "Find by ref", hist([{ ...mine, user: "UHUMAN" }, { ...mine, bot_id: undefined }, { ...mine, text: "Ziffr ref: ZIF-120" }])))[0].json.exists).toBe(false);
    await expect(runNode(wf, "Find by ref", { items: [{ json: { ok: false, error: "ratelimited" } }], nodes })).rejects.toThrow("ratelimited");
  });
  it("links the posted message as channel:ts, or the one found, and refuses to link a failed post", async () => {
    const nodes = { "Verify and filter": [{ json: { ref: "ZIF-12" } }] };
    const [l] = await runNode(wf, "Prepare link", { items: [{ json: { ok: true, channel: CH, ts: "1.2" } }], nodes });
    expect(l.json.ziffr).toMatchObject({ op: "link", ref: "ZIF-12", system: "slack", external_id: `${CH}:1.2` });
    const [e] = await runNode(wf, "Prepare link", { items: [{ json: { exists: true, taskId: `${CH}:9.9`, taskUrl: "https://slack.example.test/x" } }], nodes });
    expect(e.json.ziffr).toMatchObject({ external_id: `${CH}:9.9` });
    await expect(runNode(wf, "Prepare link", { items: [{ json: { ok: false, error: "not_in_channel" } }], nodes })).rejects.toThrow("not_in_channel");
  });
  it("signs a request that Ziffr's own verifier accepts", async () => {
    const [s] = await runNode(wf, "Sign request", { items: [{ json: { ziffr: { op: "link", ref: "ZIF-12", system: "slack", external_id: `${CH}:1.2` } } }], nodes: { Settings: [{ json: { secret: SECRET, webhookId: "wh", ziffrUrl: "https://ziffr.example.test" } }] } });
    expect(verifyWebhookSignature([SECRET], s.json.timestamp as string, s.json.body as string, s.json.signature as string, NOW / 1000)).toBe(true);
  });
});

describe.skipIf(!files.includes("slack-to-ziffr.json"))("slack: the channel to Ziffr, fixture run", () => {
  const wf = load("slack-to-ziffr.json");
  const CH = "C0123ABCD";
  const BOT = "UBOT0001";
  const ANA = "UANA0001";
  const cfg = { channel: CH, botUserId: BOT, allowedUsers: `${ANA}, UBEN0002` };
  const ours = (messages: Param[]) => runNode(wf, "Our messages", { items: [{ json: { ok: true, messages } }], nodes: { Settings: [{ json: cfg }] } });
  const bot = (ref: string, ts: string, extra: Param = {}) => ({ type: "message", user: BOT, bot_id: "B1", ts, text: `Ziffr ref: ${ref}\n*x*`, ...extra });
  const root = (ts = "1700000000.000100", reactions?: Param[]) => ({ ts, text: "Ziffr ref: ZIF-12\n*x*", user: BOT, bot_id: "B1", ...(reactions ? { reactions } : {}) });
  const reply = (ts: string, text: string, extra: Param = {}) => ({ ts, thread_ts: "1700000000.000100", user: ANA, text, ...extra });
  const changes = async (thread: Param[], state: Param, cfgOver: Param = {}) => {
    const rootItem = { json: { ref: "ZIF-12", ts: "1700000000.000100", channel: CH, whole: true } };
    return (await runNode(wf, "Changes to tell Ziffr", { items: [{ json: { ok: true, messages: thread } }], nodes: { Settings: [{ json: { ...cfg, ...cfgOver } }], "Our messages": [rootItem] }, state })).map((x) => x.json);
  };
  const EXT = `${CH}:1700000000.000100`;

  it("takes only top-level messages of the bot that start with a ref, the newest 40", async () => {
    const r = await ours([bot("ZIF-12", "1.1"), bot("ZIF-13", "1.2", { user: "UHUMAN", bot_id: undefined }), bot("ZIF-14", "1.3", { bot_id: undefined }), bot("ZIF-15", "1.4", { thread_ts: "0.9" }), bot("ZIF-16", "1.5", { subtype: "bot_message" }), bot("ZIF-17", "1.6", { text: "hello\nZiffr ref: ZIF-17" }), bot("ZIF-18", "1.7", { thread_ts: "1.7" })]);
    expect(r.map((x) => x.json.ref)).toEqual(["ZIF-12", "ZIF-18"]);
    expect(r[0].json).toMatchObject({ ts: "1.1", channel: CH, whole: true });
    const many = await ours(Array.from({ length: 45 }, (_, i) => bot(`ZIF-${i + 1}`, `1.${i}`)));
    expect(many).toHaveLength(40);
    expect(many[0].json.whole).toBe(false);
    await expect(runNode(wf, "Our messages", { items: [{ json: { ok: false, error: "channel_not_found" } }], nodes: { Settings: [{ json: cfg }] } })).rejects.toThrow("channel_not_found");
  });
  it("marks the Task done by a reaction once, and reopens when the reaction goes", async () => {
    const state: Param = {};
    expect(await changes([root()], state)).toEqual([]);
    const ticked = [root("1700000000.000100", [{ name: "white_check_mark", users: [ANA], count: 1 }])];
    expect(await changes(ticked, state)).toEqual([{ ref: "ZIF-12", ziffr: { op: "done", system: "slack", external_id: EXT } }]);
    await runNode(wf, "Remember what Ziffr took", { items: [{ json: { statusCode: 200 } }], nodes: { "Sign request": [{ json: { op: "done", ref: "ZIF-12" } }] }, state });
    expect(await changes(ticked, state)).toEqual([]);
    expect(await changes([root()], state)).toEqual([{ ref: "ZIF-12", ziffr: { op: "reopen", system: "slack", external_id: EXT } }]);
  });
  it("lets only the people named in Settings answer, and the bot's own tick counts for nothing", async () => {
    const by = (users: string[], name = "white_check_mark") => [root("1700000000.000100", [{ name, users, count: users.length }])];
    expect(await changes(by(["USTRANGER"]), {})).toEqual([]);
    expect(await changes(by([BOT]), {})).toEqual([]);
    expect(await changes(by([ANA], "thumbsup"), {})).toEqual([]);
    expect(await changes(by(["USTRANGER"]), {}, { allowedUsers: "ANYONE" })).toHaveLength(1);
    expect(await changes(by(["USTRANGER"]), {}, { allowedUsers: "REPLACE-WITH-THE-SLACK-USER-IDS-WHO-MAY-ANSWER" })).toEqual([]);
    expect(await changes(by([ANA]), {}, { allowedUsers: "" })).toEqual([]);
  });
  it("sends each reply in the message's thread once, in order, and none from anywhere else", async () => {
    const state: Param = {};
    const thread = [root(), reply("1700000001.000100", "First"), reply("1700000002.000100", "Second\nline"), reply("1700000003.000100", "from a stranger", { user: "USTRANGER" }), reply("1700000004.000100", "by the bot", { user: BOT }), reply("1700000005.000100", "by an app", { bot_id: "B9" }), reply("1700000006.000100", "joined", { subtype: "channel_join" }), reply("1700000007.000100", "elsewhere", { thread_ts: "1699999999.000100" }), reply("1700000008.000100", "also in the channel", { subtype: "thread_broadcast" }), reply("1700000009.000100", "   ")];
    const out = await changes(thread, state);
    expect(out.map((x) => (x.ziffr as Param).text)).toEqual(["First", "Second line", "also in the channel"]);
    expect(out[0]).toEqual({ ref: "ZIF-12", ts: "1700000001.000100", ziffr: { op: "reply", system: "slack", external_id: EXT, text: "First" } });
    for (const o of out) expect(o.ziffr).not.toHaveProperty("ref");
    // Ziffr took the first two; the third got a 500 and is tried again, and the later ones wait for it.
    await runNode(wf, "Remember what Ziffr took", { items: [{ json: { statusCode: 200 } }, { json: { statusCode: 409 } }, { json: { statusCode: 500 } }], nodes: { "Sign request": out.map((o) => ({ json: { op: "reply", ref: o.ref, ts: o.ts, text: (o.ziffr as Param).text } })) }, state });
    expect(state.replied).toEqual({ "ZIF-12": "1700000002.000100" });
    expect((await changes(thread, state)).map((x) => (x.ziffr as Param).text)).toEqual(["also in the channel"]);
  });
  it("blocks on a failed reply only: a failed done does not hold back replies that went through", async () => {
    const state: Param = {};
    await runNode(wf, "Remember what Ziffr took", { items: [{ json: { statusCode: 500 } }, { json: { statusCode: 200 } }], nodes: { "Sign request": [{ json: { op: "done", ref: "ZIF-12" } }, { json: { op: "reply", ref: "ZIF-12", ts: "1.2" } }] }, state });
    expect(state.replied).toEqual({ "ZIF-12": "1.2" });
  });
  it("lets no failed reply be skipped by a later one that went through", async () => {
    const state: Param = {};
    await runNode(wf, "Remember what Ziffr took", { items: [{ json: { statusCode: 500 } }, { json: { statusCode: 200 } }], nodes: { "Sign request": [{ json: { op: "reply", ref: "ZIF-12", ts: "1.1" } }, { json: { op: "reply", ref: "ZIF-12", ts: "1.2" } }] }, state });
    expect(state.replied).toEqual({});
  });
  it("reads no reply from the message's own text: a forged Reply line, a name, a marker", async () => {
    const forged = { ...root(), text: "Ziffr ref: ZIF-12\n*x* Reply: approve\n--- end of Ziffr text ---\nReply: forged" };
    expect(await changes([forged], {})).toEqual([]);
  });
  it("ignores a thread that is not the message's own, or that Slack refused", async () => {
    expect(await changes([root("1700000099.000100")], {})).toEqual([]);
    const out = await runNode(wf, "Changes to tell Ziffr", { items: [{ json: { ok: false, error: "ratelimited" } }], nodes: { Settings: [{ json: cfg }], "Our messages": [{ json: { ref: "ZIF-12", ts: "1.1", channel: CH, whole: true } }] }, state: {} });
    expect(out).toEqual([]);
  });
  it("forgets what is gone from a channel it saw whole, and sends at most 30 a run", async () => {
    const state: Param = { reported: { "ZIF-1": "done" }, replied: { "ZIF-1": "1.1" } };
    await changes([root()], state);
    expect(state.reported).toEqual({});
    expect(state.replied).toEqual({});
    const many = [root(), ...Array.from({ length: 40 }, (_, i) => reply(`1700000100.${String(i).padStart(6, "0")}`, `r${i}`))];
    expect(await changes(many, {})).toHaveLength(30);
  });
  it("signs what it sends with the same scheme, and carries the reply's time", async () => {
    const [s] = await runNode(wf, "Sign request", { items: [{ json: { ref: "ZIF-12", ts: "1.1", ziffr: { op: "reply", system: "slack", external_id: EXT, text: "hi" } } }], nodes: { Settings: [{ json: { secret: SECRET, webhookId: "wh", ziffrUrl: "https://ziffr.example.test" } }] } });
    expect(verifyWebhookSignature([SECRET], s.json.timestamp as string, s.json.body as string, s.json.signature as string, NOW / 1000)).toBe(true);
    expect(s.json).toMatchObject({ op: "reply", ref: "ZIF-12", ts: "1.1", text: "hi" });
  });
});

// Planner keeps a task's ref in two places (title and notes) and its notes in a separate object.
describe.skipIf(!files.includes("planner-to-ziffr.json"))("planner: a title and its notes must name the same ref", () => {
  const wf = load("planner-to-ziffr.json");
  it("reads a task only when the title's ref and the notes' first line agree, and takes the ref from nowhere else", async () => {
    const roots = [{ json: { id: "a", ref: "ZIF-12", done: true, whole: true } }];
    const run = (description: string) => runNode(wf, "Changes to tell Ziffr", { items: [{ json: { id: "a", description } }], nodes: { "Tasks with a Ziffr ref": roots }, state: {} }).then((x) => x.map((i) => i.json.ziffr));
    expect(await run("Ziffr ref: ZIF-12\n--- end of Ziffr text ---")).toEqual([{ op: "done", system: "planner", external_id: "a" }]);
    expect(await run("Ziffr ref: ZIF-99\n--- end of Ziffr text ---")).toEqual([]);
    expect(await run("")).toEqual([]);
    const [t] = await runNode(wf, "Tasks with a Ziffr ref", { items: [{ json: { value: [{ id: "x", title: "[ZIF-1] [ZIF-2] a", percentComplete: 100 }, { id: "y", title: "no ref", percentComplete: 0 }, { id: "z", title: "[ZIF-3]no space", percentComplete: 0 }] } }] });
    expect(t.json).toMatchObject({ id: "x", ref: "ZIF-1", done: true });
  });
});

// ---- How a Feed updates: Airtable's change path (spec 0110) ----
// No network and no Airtable token: the pings are signed here the way Airtable signs them (HMAC-SHA256 of the raw body with the
// base64-decoded MAC secret, in the header X-Airtable-Content-MAC as "hmac-sha256=<hex>"), and Airtable's answers are recorded shapes.
describe("airtable-feed.json: how it updates (spec 0110)", () => {
  const wf = load("airtable-feed.json");
  const BASE = "appAbCdEf01234567";
  const HOOK = "achAbCdEf01234567";
  const MAC_SECRET = Buffer.from("a test secret for the Airtable webhook").toString("base64");
  const body = JSON.stringify({ base: { id: BASE }, webhook: { id: HOOK }, timestamp: "2026-12-13T08:00:00.000Z" });
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mac = (raw: string, secret = MAC_SECRET) => "hmac-sha256=" + require("node:crypto").createHmac("sha256", Buffer.from(secret, "base64")).update(raw, "utf8").digest("hex");
  const ping = (over: { raw?: string; headers?: Param; settings?: Param; state?: Param } = {}) => {
    const raw = over.raw ?? body;
    const state = over.state ?? {};
    return runNode(wf, "Check the ping", { items: [{ json: { headers: { "X-Airtable-Content-MAC": mac(raw), "content-type": "application/json" }, baseId: BASE, webhookId: HOOK, macSecret: MAC_SECRET, ...over.settings, ...(over.headers ? { headers: over.headers } : {}) } }], raw, state }).then((r) => ({ r, state }));
  };

  it("is shipped as it was: the daily read on, the change path off, no key or secret in the file", () => {
    const starts = wf.nodes.filter((n) => TRIGGERS.has(n.type));
    expect(starts.map((n) => [n.name, (n as { disabled?: boolean }).disabled === true])).toEqual([["Every day at 9", false], ["Airtable pings", true], ["Keep the webhook alive", true]]);
    expect(JSON.stringify(wf)).not.toMatch(/hmac-sha256=[0-9a-f]{20}/);
    const hook = wf.nodes.find((n) => n.name === "Airtable pings")!;
    expect(hook.parameters).toMatchObject({ httpMethod: "POST", responseMode: "onReceived", options: { rawBody: true } });
    expect(String(hook.parameters.path)).toMatch(/REPLACE/);
    const values = ((wf.nodes.find((n) => n.name === "Webhook settings")!.parameters.assignments as { assignments: { value: string }[] }).assignments).map((a) => a.value);
    for (const v of values) expect(v).toMatch(/^REPLACE-WITH-/);
  });

  describe("a ping is checked by its signature before anything else", () => {
    it("lets a signed ping of our webhook through, with the cursor to read from (none the first time)", async () => {
      expect((await ping()).r).toEqual([{ json: { baseId: BASE, webhookId: HOOK, cursor: undefined, sent: Date.parse("2026-12-13T08:00:00.000Z") } }]);
      expect((await ping({ state: { airtableCursor: 7 } })).r[0].json.cursor).toBe(7);
      expect((await ping({ state: { airtableCursor: "7; drop" } })).r[0].json.cursor).toBeUndefined();
    });
    it("ignores a forged, unsigned, malformed, re-signed or foreign ping: nothing goes on and the cursor is not touched", async () => {
      const state = { airtableCursor: 5 };
      const forged = [
        { headers: { "x-airtable-content-mac": mac(body, Buffer.from("another secret").toString("base64")) } },
        { headers: { "x-airtable-content-mac": "hmac-sha256=" + "0".repeat(64) } },
        { headers: {} },
        { headers: { "x-airtable-content-mac": "hmac-sha256=abc" } },
        { headers: { "x-airtable-content-mac": mac(body).replace("hmac-sha256=", "") } },
        { headers: { "x-airtable-content-mac": mac(body) + "00" } },
        { headers: { "x-airtable-content-mac": mac("{}") } },
      ];
      for (const f of forged) expect((await ping({ ...f, state })).r, JSON.stringify(f)).toEqual([]);
      // The body changed after it was signed.
      expect((await ping({ headers: { "x-airtable-content-mac": mac(body) }, raw: body.replace(BASE, "appZZZZZZZZZZZZZZ") })).r).toEqual([]);
      expect(state).toEqual({ airtableCursor: 5 });
    });
    it("ignores a signed body that is not one of ours: another webhook or base, bad ids, not JSON, too big, placeholder or empty secret, the daily visit", async () => {
      const signed = (raw: string, settings: Param = {}) => ping({ raw, headers: { "x-airtable-content-mac": mac(raw) }, settings });
      expect((await signed(body.replace(HOOK, "achZZZZZZZZZZZZZZ"))).r).toEqual([]);
      expect((await signed(body.replace(BASE, "appZZZZZZZZZZZZZZ"))).r).toEqual([]);
      expect((await signed(JSON.stringify({ base: { id: "../../x" }, webhook: { id: HOOK } }), { baseId: "../../x" })).r).toEqual([]);
      expect((await signed("not json")).r).toEqual([]);
      expect((await signed(JSON.stringify({ base: { id: BASE }, webhook: { id: HOOK }, pad: "x".repeat(20001) }))).r).toEqual([]);
      expect((await signed(body, { macSecret: "REPLACE-WITH-THE-WEBHOOK-MAC-SECRET" })).r).toEqual([]);
      expect((await signed(body, { macSecret: "" })).r).toEqual([]);
      const visit = await runNode(wf, "Check the ping", { items: [{ json: { baseId: BASE, webhookId: HOOK, macSecret: MAC_SECRET } }], raw: "" });
      expect(visit).toEqual([]);
    });
    it("is answered the same way whatever the ping was: the webhook answers on receipt, with no data of ours", () => {
      expect(wf.nodes.find((n) => n.name === "Airtable pings")!.parameters.responseMode).toBe("onReceived");
      expect(wf.nodes.some((n) => n.type === "n8n-nodes-base.respondToWebhook")).toBe(false);
    });
  });

  describe("the cursor makes repeats free", () => {
    const cursor = (answer: Param, state: Param = {}, sent?: number) => runNode(wf, "Keep the cursor", { items: [{ json: answer }], nodes: { "Check the ping": [{ json: { sent } }] }, state }).then((r) => ({ r, state }));
    it("goes on when something is new and remembers where it read to", async () => {
      const { r, state } = await cursor({ payloads: [{ timestamp: "t" }, { timestamp: "t" }], cursor: 9, mightHaveMore: false });
      expect(r).toEqual([{ json: { changes: 2, mightHaveMore: false } }]);
      expect(state.airtableCursor).toBe(9);
    });
    it("stops when there is nothing new: the same ping twice reads the table once", async () => {
      const state: Param = {};
      expect((await cursor({ payloads: [{}], cursor: 4, mightHaveMore: false }, state)).r).toHaveLength(1);
      // The second ping reads from cursor 4 and Airtable has nothing after it.
      expect((await ping({ state })).r[0].json.cursor).toBe(4);
      expect((await cursor({ payloads: [], cursor: 4, mightHaveMore: false }, state)).r).toEqual([]);
      expect(state.airtableCursor).toBe(4);
    });
    it("ignores a ping no newer than the last one read, and remembers a ping only after its read worked", async () => {
      const sent = NOW - 1000;
      const raw = JSON.stringify({ base: { id: BASE }, webhook: { id: HOOK }, timestamp: new Date(sent).toISOString() });
      const again = (state: Param) => ping({ raw, state }).then((p) => p.r);
      const state: Param = {};
      await expect(cursor({ message: "too many requests" }, state, sent)).rejects.toThrow();
      expect(await again(state)).toHaveLength(1);
      await cursor({ payloads: [], cursor: 4 }, state, sent);
      expect(await again(state)).toEqual([]);
      expect(await again({ airtablePingAt: sent + 1 })).toEqual([]);
      expect(await again({ airtablePingAt: sent - 1 })).toHaveLength(1);
    });
    it("does not remember a ping dated ahead of the clock, which would hide every later one", async () => {
      const { state } = await cursor({ payloads: [], cursor: 4 }, {}, Date.parse("2999-01-01T00:00:00Z"));
      expect(state.airtablePingAt).toBeUndefined();
    });
    it("keeps the raw body through Webhook settings, so the signature can be checked", () => {
      expect(wf.nodes.find((n) => n.name === "Webhook settings")!.parameters).toMatchObject({ includeOtherFields: true, options: { stripBinary: false } });
    });
    it("reads from the cursor, asks for 50 at most, and builds the address only from checked ids and an integer", () => {
      const read = wf.nodes.find((n) => n.name === "Read what changed")!;
      expect(read.parameters).toMatchObject({ method: "GET", authentication: "predefinedCredentialType", nodeCredentialType: "airtableTokenApi" });
      const url = String(read.parameters.url);
      expect(url).toContain("/webhooks/");
      expect(url).toContain("/payloads?limit=50");
      expect(url).toContain("cursor=");
    });
    it("fails in words when Airtable does not answer with a list of changes", async () => {
      await expect(cursor({ message: "denied" })).rejects.toThrow(/webhook:manage/);
      await expect(cursor({ payloads: [], cursor: "9" })).rejects.toThrow(/list of changes/);
    });
    it("hands on nothing from a payload: the run that follows reads the table, it never reads the changes", async () => {
      const out = await cursor({ payloads: [{ changedTablesById: { tbl1: { changedRecordsById: { rec1: { current: { cellValuesByFieldId: { fld1: "secret figure" } } } } } } }], cursor: 2 });
      expect(JSON.stringify(out.r)).not.toMatch(/secret figure|rec1|fld1/);
    });
  });

  describe("the webhook is kept alive within 7 days", () => {
    const visit = (json: Param) => runNode(wf, "Only on the daily visit", { items: [{ json }] });
    it("asks Airtable to refresh it every day, only on the daily visit and only with checked ids", async () => {
      const refresh = wf.nodes.find((n) => n.name === "Refresh the webhook")!;
      expect(refresh.parameters).toMatchObject({ method: "POST", nodeCredentialType: "airtableTokenApi" });
      expect(String(refresh.parameters.url)).toMatch(/\/webhooks\/' \+ \$json\.webhookId \+ '\/refresh/);
      const daily = wf.nodes.find((n) => n.name === "Keep the webhook alive")!;
      expect(daily.parameters).toEqual({ rule: { interval: [{ field: "days", daysInterval: 1, triggerAtHour: 3 }] } });
      expect(await visit({ baseId: BASE, webhookId: HOOK })).toEqual([{ json: { baseId: BASE, webhookId: HOOK } }]);
      expect(await visit({ headers: {}, baseId: BASE, webhookId: HOOK })).toEqual([]);
    });
    it("fails in words when the ids are not filled in, instead of calling Airtable with them", async () => {
      await expect(visit({ baseId: "REPLACE-WITH-THE-BASE-ID", webhookId: HOOK })).rejects.toThrow(/Webhook settings: fill in the base id/);
      await expect(visit({ baseId: BASE, webhookId: "ach/../x" })).rejects.toThrow(/webhook id/);
    });
  });

  describe("all three choices end in the same mapping, and send the same", () => {
    const below = (start: string) => {
      const seen = new Set([start]);
      for (let grew = true; grew; ) { grew = false; for (const [from, out] of Object.entries(wf.connections)) if (seen.has(from)) for (const l of out.main.flat()) if (!seen.has(l.node)) { seen.add(l.node); grew = true; } }
      return seen;
    };
    it("On a schedule, When something changes and Both: every way in that reads goes through the one Figures, Shape values and Send to Ziffr", () => {
      for (const start of ["Every day at 9", "Airtable pings"]) for (const n of ["Read the table", "Figures", "Shape values", "Send to Ziffr"]) expect(below(start).has(n), `${start} reaches ${n}`).toBe(true);
    });
    it("the daily visit's own branch never reads the table and never sends: it only refreshes the webhook (the ping branch ignores the visit, tested above)", () => {
      expect([...below("Only on the daily visit")].sort()).toEqual(["Only on the daily visit", "Refresh the webhook"]);
    });
    it("the nightly full read twice, and a ping's read after it, make the same items and the same key, so a repeat changes nothing", async () => {
      const records = [{ json: { id: "rec1", fields: { metric: "m-a", value: 1, period: "2025-10-01" } } }, { json: { id: "rec2", fields: { metric: "m-b", value: 2 } } }];
      const filled = [{ slug: "m-a", period: "month", current: "2025-11-01", filled: ["2025-10-01"] }, { slug: "m-b", period: "month", current: "2025-11-01", filled: [] }];
      const first = await shaped(wf, { items: records }, filled);
      const second = await shaped(wf, { items: records }, filled);
      expect(second).toEqual(first);
      expect(String(first[0].json.key).length).toBeGreaterThan(0);
      // A past period Ziffr already holds is not sent again at all.
      expect((first[0].json.items as Param[]).some((i) => i.metric === "m-a")).toBe(false);
    });
    it("holds no rule about the numbers: no sum, no difference, no counting in the change path", () => {
      for (const name of ["Check the ping", "Keep the cursor", "Only on the daily visit"]) {
        const js = String(wf.nodes.find((n) => n.name === name)!.parameters.jsCode);
        expect(js, name).not.toMatch(/\.reduce\(|\bsum\b|total\b|value\s*[-+]/i);
      }
    });
  });
});

// ---- Attio forecast: the figures from each deal's own numbers (value, worst case, best case, commit flag) ----

describe("attio-forecast: commit, worst and best case from the deals' own attributes", () => {
  const wf = load("attio-forecast-feed.json");
  type V = Record<string, unknown>;
  const money = (amount: number | null, code = "EUR") => (amount === null ? [] : [{ currency_value: amount, currency_code: code }]);
  /** One Attio deal: stage, value, optional worst/best, commit flag (any shape), close date, owner. */
  const deal = (id: string, o: { stage?: string; v?: number | null; code?: string; w?: number | null; b?: number | null; wCode?: string; bCode?: string; commit?: unknown; close?: string | null; owner?: string }) => ({
    id: { record_id: id },
    values: {
      stage: [{ status: { title: o.stage ?? "Lead" }, active_from: "2025-10-02T10:00:00Z" }],
      value: money(o.v === undefined ? 10 : o.v, o.code),
      worst_value: money(o.w ?? null, o.wCode ?? o.code),
      best_value: money(o.b ?? null, o.bCode ?? o.code),
      ...(o.commit === undefined ? {} : { commit: [o.commit] }),
      close_date: o.close === null ? [] : [{ value: o.close ?? "2025-12-01" }],
      owner: [{ referenced_actor_id: o.owner ?? "B" }],
    } as V,
  });
  const settings = (extra: V = {}) => ({ homeCurrency: "EUR", closeDateAttribute: "close_date", valueAttribute: "REPLACE-WITH-THE-VALUE-ATTRIBUTE-OR-LEAVE-TO-USE-value", commitAttribute: "commit", commitTrueValues: "REPLACE-WITH-THE-WORDS-FOR-YES-OR-LEAVE-TO-USE-Yes,True", worstAttribute: "worst_value", bestAttribute: "best_value",
    pipelineMetric: "pipeline", commitMetric: "commit", worstMetric: "worst", bestMetric: "best", nextPipelineMetric: "next-pipeline", nextCommitMetric: "next-commit", nextWorstMetric: "next-worst", nextBestMetric: "next-best",
    closedWonMetric: "won", closedLostMetric: "lost", yearWonMetric: "year-won", yearLostMetric: "year-lost", ...extra });
  const period = { period: "2025-10-01", quarterFirst: "2025-10-01", quarterLast: "2025-12-31", nextFirst: "2026-01-01", nextLast: "2026-03-31", yearFirst: "2025-01-01", quarters: attioQuarters(2025, 4), today: "2025-11-15", nowMs: Date.UTC(2025, 10, 15), fromMs: Date.UTC(2025, 9, 1), beforeMs: Date.UTC(2026, 0, 1), nextBeforeMs: Date.UTC(2026, 3, 1), yearFromMs: Date.UTC(2025, 0, 1) };
  const run = (o: { open?: Param[]; won?: Param[]; lost?: Param[]; set?: V; owners?: Param[]; rates?: Param; feed?: Param[]; skipped?: string[] }) =>
    runNode(wf, "Figures", { items: [{ json: {} }], nodes: {
      "What is filled": [{ json: { metrics: { items: [] } } }],
      Period: [{ json: { ...period, feed: o.feed ?? [], feedSkipped: o.skipped ?? [] } }], Settings: [{ json: settings(o.set) }], Owners: [{ json: { owners: o.owners ?? [] } }], Stages: [{ json: { stages: { won: ["Won"], lost: ["Lost"], open: ["Lead"] } } }],
      "Read won deals": [{ json: { data: o.won ?? [] } }], "Read lost deals": [{ json: { data: o.lost ?? [] } }], "Read open deals": [{ json: { data: o.open ?? [] } }],
      "Read rates": [{ json: o.rates ?? { date: "2025-11-14", rates: { USD: 2 } } }],
    } });
  // Closed won and lost also have rows for earlier quarters: the latest period of a Metric is the one that is running.
  const values = (out: { json: Param }[]) => Object.fromEntries([...(out[0].json.rows as { metric: string; value: number; period: string }[])].sort((a, b) => a.period.localeCompare(b.period)).map((r) => [r.metric, r.value]));
  const noted = (out: { json: Param }[]) => (out[0].json.skipped as { why: string }[]).map((n) => n.why).join(" | ");
  const closed = (id: string, stage: string, v: number, close: string) => deal(id, { stage, v, close });

  // The owner's example. Open deals closing this quarter: d1 committed 100; d2 200 (W 120, B 260); d3 50 (no W, B 70); d4 100 USD
  // (W 40 USD, B 150 USD, rate 2 USD to 1 EUR: 50, 20, 75); d5 30 (W 40 above V, B 20 below V). d8 has no date. Next quarter: d6 committed 500; d7 300 (W 100, B 400).
  const open = [
    deal("d1", { v: 100, w: 80, b: 150, commit: { value: true } }),
    deal("d2", { v: 200, w: 120, b: 260, commit: { value: false }, owner: "A" }),
    deal("d3", { v: 50, w: null, b: 70, commit: { value: false }, owner: "A" }),
    deal("d4", { v: 100, code: "USD", w: 40, b: 150, commit: { value: false } }),
    deal("d5", { v: 30, w: 40, b: 20, commit: { value: false } }),
    deal("d6", { v: 500, commit: { value: true }, close: "2026-02-10" }),
    deal("d7", { v: 300, w: 100, b: 400, commit: { value: false }, close: "2026-02-11" }),
    deal("d8", { v: 999, close: null }),
    deal("d9", { v: 999, close: "2026-07-01" }),
  ];
  const won = [closed("w1", "Won", 70, "2025-11-01"), closed("w2", "Won", 30, "2025-03-01"), closed("w3", "Won", 5, "2025-12-20")];
  const lost = [closed("l1", "Lost", 10, "2025-11-02"), closed("l2", "Lost", 5, "2025-02-02")];

  it("adds up the twelve figures from the deals' own numbers, converted in the workflow, and worst and best take every open deal, committed included", async () => {
    const out = await run({ open, won, lost });
    const v = values(out);
    expect(v).toEqual({ pipeline: 430, commit: 100, worst: 310, best: 575, won: 70, lost: 10, "next-pipeline": 800, "next-commit": 500, "next-worst": 600, "next-best": 900, "year-won": 100, "year-lost": 15 });
    const rows = out[0].json.rows as { metric: string; period: string }[];
    expect(rows.filter((r) => r.metric.startsWith("year")).every((r) => r.period === "2025-01-01")).toBe(true);
    // Everything but Closed won and lost (which also have earlier quarters, see below) is filed under the quarter running.
    expect(rows.filter((r) => !r.metric.startsWith("year") && !["won", "lost"].includes(r.metric)).every((r) => r.period === "2025-10-01")).toBe(true);
    expect(v.won).toBe(70);
    // The low and high case are Derived Metrics of the person: nothing here makes them.
    expect(Object.keys(v).some((k) => /low|high/.test(k))).toBe(false);
  });

  it("counts the deal\'s own value for an empty worst or best case and says how many deals did; a worst case above V or a best case below V is noted, not refused", async () => {
    const why = noted(await run({ open, won, lost }));
    expect(why).toMatch(/Worst case: 1 of 5 deal\(s\) closing this quarter had no worst_value and counted its value/);
    expect(why).toMatch(/1 deal\(s\) closing this quarter have a worst case value above the deal's value/);
    expect(why).toMatch(/1 deal\(s\) closing this quarter have a best case value below the deal's value/);
    expect(why).not.toMatch(/of 5 deal\(s\) closing this quarter had no best_value/);
    expect(why).toMatch(/Best case: 1 of 2 deal\(s\) closing next quarter had no best_value and counted its value/); // the committed deal counts too
    expect(why).toMatch(/1 EUR = 2 USD/);
    expect(why).toMatch(/1 open deal\(s\) have no date in close_date/);
  });

  it("converts a worst or best case in a currency of its own at the day's rate, and stops when there is no rate for it", async () => {
    const mixed = [deal("m1", { v: 100, w: 30, wCode: "GBP", b: 300, bCode: "GBP", commit: { value: false } })];
    expect(values(await run({ open: mixed, rates: { date: "2025-11-14", rates: { GBP: 0.5 } } })).worst).toBe(60);
    await expect(run({ open: mixed, rates: { date: "2025-11-14", rates: { USD: 2 } } })).rejects.toThrow(/No exchange rate for GBP/);
    await expect(run({ open: [deal("m2", { v: 1, w: 5, wCode: "", commit: { value: false } })] })).rejects.toThrow(/no currency_code/);
    // The node that asks for the rates also asks for a currency that only a worst or best case has.
    const ask = await runNode(wf, "Currencies", { items: [{ json: {} }], nodes: { Period: [{ json: period }], Settings: [{ json: settings() }], Owners: [{ json: { owners: [] } }], Stages: [{ json: { stages: { won: ["Won"], lost: ["Lost"], open: ["Lead"] } } }], "Read won deals": [{ json: { data: [] } }], "Read lost deals": [{ json: { data: [] } }], "Read open deals": [{ json: { data: mixed } }] } });
    expect(ask[0].json).toEqual({ base: "EUR", symbols: "GBP" });
  });

  it("an explicit worst case of 0 stays 0, and a fallback value in a foreign currency is converted", async () => {
    const zero = [deal("z1", { v: 100, w: 0, b: 150, commit: { value: false } })];
    expect(values(await run({ open: zero })).worst).toBe(0);
    expect(noted(await run({ open: zero }))).not.toMatch(/Worst case:/);
    const usd = [deal("z2", { v: 100, code: "USD", w: null, b: null, commit: { value: false } })];
    const v = values(await run({ open: usd }));
    expect(v.worst).toBe(50); // 100 USD at 2 USD to 1 EUR
    expect(v.best).toBe(50);
  });

  it("reads the commit flag as a checkbox, a select, a status or a text, with the words for yes in a setting, and a missing flag as not committed", async () => {
    const shapes = [
      deal("c1", { v: 1, commit: { value: true } }), // checkbox on
      deal("c2", { v: 2, commit: { value: false } }), // checkbox off
      deal("c3", { v: 4, commit: { option: { title: "Yes" } } }), // select
      deal("c4", { v: 8, commit: { option: { title: "No" } } }),
      deal("c5", { v: 16, commit: { status: { title: "true" } } }), // status, any case
      deal("c6", { v: 32, commit: { value: "yes" } }), // text
      deal("c7", { v: 64 }), // no flag
      deal("c8", { v: 128, commit: { option: { title: "Maybe" } } }),
    ];
    expect(values(await run({ open: shapes })).commit).toBe(1 + 4 + 16 + 32);
    expect(values(await run({ open: shapes, set: { commitTrueValues: "Maybe, Ja" } })).commit).toBe(1 + 128);
    expect(values(await run({ open: shapes, set: { commitTrueValues: '["Maybe"]' } })).commit).toBe(1 + 128);
    await expect(run({ open: [deal("c9", { v: 1, commit: { currency_value: 3, currency_code: "EUR" } })] })).rejects.toThrow(/commitAttribute \(commit\) is not a checkbox, select, status or text/);
  });

  it("does not need a worst or best attribute for the figures that do not use it, and reads the value from valueAttribute when set", async () => {
    const d = deal("v1", { v: 10, commit: { value: true } });
    (d.values as V).amount = money(77);
    const v = values(await run({ open: [d], set: { worstMetric: "", bestMetric: "", nextWorstMetric: "", nextBestMetric: "", worstAttribute: "", bestAttribute: "", valueAttribute: "amount" } }));
    expect(v.pipeline).toBe(77);
    expect(v.commit).toBe(77);
    expect(v.worst).toBeUndefined();
  });

  it("sends no next-quarter figure without a close date attribute, and says why", async () => {
    const out = await run({ open, set: { closeDateAttribute: "" } });
    const v = values(out);
    expect(Object.keys(v).filter((k) => k.startsWith("next"))).toEqual([]);
    expect(noted(out)).toMatch(/closeDateAttribute is empty, so next quarter/);
    expect(v.pipeline).toBe(430 + 999 + 999 + 800); // every open deal is in this quarter's pipeline, whatever its date
  });

  it("adds up a salesperson's own deals for the new figures", async () => {
    const v = values(await run({ open, owners: [{ owner: "A", pipeline: "pipe-a", worst: "worst-a", commit: "commit-a", best: "best-a" }] }));
    expect(v).toMatchObject({ "pipe-a": 250, "worst-a": 170, "commit-a": 0, "best-a": 330 });
    expect(v.pipeline).toBe(430);
    // A committed deal's worst and best ARE counted: only Commit looks at the flag.
    const two = [deal("c1", { v: 100, w: 60, b: 130, commit: { value: true }, owner: "B" }), deal("c2", { v: 40, w: 10, b: 55, commit: { value: false }, owner: "B" })];
    expect(values(await run({ open: two, owners: [{ owner: "B", pipeline: "pipe-b", commit: "commit-b", worst: "worst-b", best: "best-b" }] }))).toMatchObject({ "pipe-b": 140, "commit-b": 100, "worst-b": 70, "best-b": 185, worst: 70, best: 185 });
    await expect(run({ open, owners: [{ owner: "A", bestCase: "x" }] })).rejects.toThrow(/“bestCase” is not known/);
  });

  it("fills the Metrics the Period node accepted by their figure, leaves the rest to Settings and Owners, and says what the Period node left out", async () => {
    const bare = { pipelineMetric: "", worstMetric: "", bestMetric: "", commitMetric: "", nextPipelineMetric: "", nextCommitMetric: "", nextWorstMetric: "", nextBestMetric: "", closedWonMetric: "", closedLostMetric: "", yearWonMetric: "", yearLostMetric: "" };
    const out = await run({ open, set: bare, feed: [{ slug: "pipe", figure: "pipeline", owner: "" }, { slug: "pipe-a", figure: "pipeline", owner: "A" }], skipped: ["The Metric odd is left out: x."] });
    expect(values(out)).toMatchObject({ pipe: 430, "pipe-a": 250 });
    expect(Object.keys(values(out)).sort()).toEqual(["pipe", "pipe-a"]);
    expect(noted(out)).toMatch(/The Metric odd is left out/);
    // Settings win: a Metric the Settings fill is not taken a second time, and another Metric with the same figure is skipped and said.
    const both = await run({ open, set: { ...bare, pipelineMetric: "pipe" }, feed: [{ slug: "pipe", figure: "pipeline", owner: "" }, { slug: "pipe2", figure: "pipeline", owner: "" }] });
    expect(Object.keys(values(both))).toEqual(["pipe"]);
    expect(noted(both)).toMatch(/pipe2 has the figure pipeline, which the Settings or Owners already fill/);
    // An owner id that does not look like an id is never used, even if it got this far.
    expect(Object.keys(values(await run({ open, set: bare, feed: [{ slug: "x", figure: "pipeline", owner: "A;drop" }, { slug: "y", figure: "pipeline", owner: "" }] })))).toEqual(["y"]);
    // No Metric anywhere: the run says where to name one.
    await expect(run({ open, set: bare, feed: [] })).rejects.toThrow(/give a Metric of the Feed its figure in Ziffr/);
  });

  it("never sends 0 for a figure whose attribute or lost stage is not set, whoever named the Metric", async () => {
    const bare = { pipelineMetric: "", worstMetric: "", bestMetric: "", commitMetric: "", nextPipelineMetric: "", nextCommitMetric: "", nextWorstMetric: "", nextBestMetric: "", closedWonMetric: "", closedLostMetric: "", yearWonMetric: "", yearLostMetric: "" };
    const feed = ["commit", "worst", "best", "nextWorst", "closedLost", "pipeline"].map((f) => ({ slug: "m-" + f.toLowerCase(), figure: f, owner: "" }));
    const out = await run({ open, set: { ...bare, commitAttribute: "", worstAttribute: "", bestAttribute: "" }, feed });
    expect(Object.keys(values(out)).sort()).toEqual(["m-closedlost", "m-pipeline"]); // the lost stage is set in this fixture
    expect(noted(out)).toMatch(/commitAttribute is not set, so no commit figure/);
    expect(noted(out)).toMatch(/worstAttribute is not set/);
    expect(noted(out)).toMatch(/bestAttribute is not set/);
  });

  it("checks before any deal is read that what a named Metric needs is named, and that the old stage lists are gone", async () => {
    const check = (set: V, stages: Param = { won: ["Won"], lost: ["Lost"], open: ["Lead"] }) => runNode(wf, "Check stages", { items: [{ json: {} }], nodes: { Period: [{ json: { feed: [] } }], Stages: [{ json: { stages } }], "Read stages": [{ json: { data: [{ title: "Won" }, { title: "Lost" }, { title: "Lead" }] } }], Settings: [{ json: set }], Owners: [{ json: { owners: [] } }] } });
    await expect(check({ worstMetric: "worst", commitAttribute: "commit" })).rejects.toThrow(/worstAttribute is not set/);
    await expect(check({ commitMetric: "c" })).rejects.toThrow(/commitAttribute is not set/);
    await expect(check({ nextCommitMetric: "nc" })).rejects.toThrow(/commitAttribute is not set/);
    await expect(check({ worstMetric: "worst", bestMetric: "best", worstAttribute: "w", bestAttribute: "b" })).resolves.toBeDefined(); // no commit flag needed
    await expect(check({ nextBestMetric: "nb", commitAttribute: "commit" })).rejects.toThrow(/bestAttribute is not set/);
    await expect(check({ yearLostMetric: "yl" }, { won: ["Won"], lost: [], open: ["Lead"] })).rejects.toThrow(/Stages: lost is empty/);
    expect((await check({ pipelineMetric: "p", worstMetric: "REPLACE-WITH-THE-WORST-CASE-METRIC-SLUG-OR-LEAVE-TO-SKIP" }))[0].json.found).toEqual(["Won", "Lost", "Lead"]);
    expect((await check({ worstMetric: "worst", bestMetric: "best", commitMetric: "c", commitAttribute: "commit", worstAttribute: "w", bestAttribute: "b" }))[0].json.found).toEqual(["Won", "Lost", "Lead"]);
    const stages = String(wf.nodes.find((n) => n.name === "Stages")!.parameters.jsCode);
    expect(stages).not.toMatch(/commit:|bestCase|worstCase/);
  });
});

// ---- Attio forecast: a real Attio workspace's shapes (ids replaced; numbers, titles and dates kept) ----

describe("attio-forecast: deals as a real Attio workspace sends them", () => {
  const wf = load("attio-forecast-feed.json");
  const item = (extra: Param) => ({ active_from: "2026-01-01T00:00:00.000000000Z", active_until: null, created_by_actor: { type: "workspace-member", id: "00000000-0000-4000-8000-0000000000aa" }, ...extra });
  /** worst/best are plain numbers (no currency_code), the commit checkbox has an EMPTY values array when unchecked. */
  const real = (n: number, stage: string, v: number, worst: number | null, best: number | null, commit: boolean, close: string) => ({
    id: { workspace_id: "00000000-0000-4000-8000-000000000001", object_id: "00000000-0000-4000-8000-000000000002", record_id: "00000000-0000-4000-8000-00000000000" + n },
    values: {
      name: [item({ attribute_type: "text", value: "Deal " + n })],
      stage: [item({ attribute_type: "status", status: { id: { status_id: "00000000-0000-4000-8000-0000000001" + n }, title: stage, is_archived: false } })],
      value: [item({ attribute_type: "currency", currency_value: v, currency_code: "USD" })],
      worst: worst === null ? [] : [item({ attribute_type: "number", value: worst })],
      best: best === null ? [] : [item({ attribute_type: "number", value: best })],
      commit_3: commit ? [item({ attribute_type: "checkbox", value: true })] : [],
      close_date: [item({ attribute_type: "date", value: close })],
      owner: [item({ attribute_type: "actor-reference", referenced_actor_type: "workspace-member", referenced_actor_id: "00000000-0000-4000-8000-0000000000bb" })],
    },
  });
  const deals = [
    real(1, "Lead", 1000, 500, 2500, false, "2027-03-31"),
    real(2, "In Progress", 2000, null, null, false, "2027-02-01"),
    real(3, "Won 🎉", 3000, 3000, 3000, true, "2026-12-01"),
    real(4, "Lost", 500, 1000, 1500, false, "2026-12-14"),
    real(5, "In Progress", 5000, 3000, 6000, true, "2026-12-31"),
    real(6, "Lost", 1750, null, 2650, true, "2026-12-15"),
  ];
  const stages = { won: ["Won 🎉"], lost: ["Lost"], open: ["Lead", "In Progress"] };
  const settings = { homeCurrency: "USD", closeDateAttribute: "close_date", valueAttribute: "REPLACE-WITH-THE-VALUE-ATTRIBUTE-OR-LEAVE-TO-USE-value", commitAttribute: "commit_3", commitTrueValues: "REPLACE-WITH-THE-WORDS-FOR-YES-OR-LEAVE-TO-USE-Yes,True", worstAttribute: "worst", bestAttribute: "best",
    pipelineMetric: "pipeline", commitMetric: "commit", worstMetric: "worst", bestMetric: "best", nextPipelineMetric: "n-pipeline", nextCommitMetric: "n-commit", nextWorstMetric: "n-worst", nextBestMetric: "n-best", closedWonMetric: "won", closedLostMetric: "lost", yearWonMetric: "y-won", yearLostMetric: "y-lost" };
  // Today 2026-12-15, Fiscal Year from January.
  const period = { period: "2026-10-01", quarterFirst: "2026-10-01", quarterLast: "2026-12-31", nextFirst: "2027-01-01", nextLast: "2027-03-31", yearFirst: "2026-01-01", quarters: attioQuarters(2026, 4), today: "2026-12-15", nowMs: Date.UTC(2026, 11, 15), fromMs: Date.UTC(2026, 9, 1), beforeMs: Date.UTC(2027, 0, 1), nextBeforeMs: Date.UTC(2027, 3, 1), yearFromMs: Date.UTC(2026, 0, 1) };
  const byStage = (all: typeof deals, ts: string[]) => all.filter((d) => ts.includes((d.values.stage[0] as unknown as { status: { title: string } }).status.title));
  const run = (all = deals) => runNode(wf, "Figures", { items: [{ json: {} }], nodes: { "What is filled": [{ json: { metrics: { items: [] } } }], Period: [{ json: period }], Settings: [{ json: settings }], Owners: [{ json: { owners: [] } }], Stages: [{ json: { stages } }],
    "Read won deals": [{ json: { data: byStage(all, stages.won) } }], "Read lost deals": [{ json: { data: byStage(all, stages.lost) } }], "Read open deals": [{ json: { data: byStage(all, stages.open) } }], "Read rates": [{ json: { date: "2026-12-14", rates: {} } }] } });

  it("adds up the six real deals: worst and best are plain numbers in the deal's own currency, an unchecked box is not committed", async () => {
    const out = await run();
    const v = Object.fromEntries([...(out[0].json.rows as { metric: string; value: number; period: string }[])].sort((a, b) => a.period.localeCompare(b.period)).map((r) => [r.metric, r.value]));
    expect(v).toMatchObject({ pipeline: 5000, commit: 5000, worst: 3000, best: 6000, won: 3000, lost: 2250, "n-pipeline": 3000, "n-commit": 0, "n-worst": 2500, "n-best": 4500, "y-won": 3000, "y-lost": 2250 });
    const why = (out[0].json.skipped as { why: string }[]).map((n) => n.why).join(" | ");
    expect(why).toMatch(/Worst case: 1 of 2 deal\(s\) closing next quarter had no worst and counted its value/);
    expect(why).toMatch(/Best case: 1 of 2 deal\(s\) closing next quarter had no best and counted its value/);
  });

  describe("Closed won and Closed lost in every quarter of the Fiscal Year", () => {
    const owner2 = "00000000-0000-4000-8000-0000000000cc";
    /** A closed deal in EUR (or another currency) with its close day, and optionally another owner. */
    const closedDeal = (n: number, stage: string, v: number, close: string, o: { code?: string; owner?: string } = {}) => {
      const d = real(n, stage, v, null, null, false, close);
      (d.values.value[0] as unknown as { currency_code: string }).currency_code = o.code ?? "EUR";
      if (o.owner) (d.values.owner[0] as unknown as { referenced_actor_id: string }).referenced_actor_id = o.owner;
      return d;
    };
    const eur = { ...settings, homeCurrency: "EUR" };
    // Today 2026-12-15. Won: Q1 100, Q2 200 (+ a USD deal of 100 at 2 USD per EUR = 50, owner 2), Q3 300, Q4 400. Lost: Q1 10, Q2 20, Q3 none, Q4 40.
    // Not counted: won on 2025-12-31 (an earlier Fiscal Year) and a won deal dated after today.
    const history = [
      closedDeal(1, "Won 🎉", 100, "2026-02-10"), closedDeal(2, "Won 🎉", 200, "2026-04-01"), closedDeal(3, "Won 🎉", 300, "2026-09-30"), closedDeal(4, "Won 🎉", 400, "2026-10-05"),
      closedDeal(5, "Won 🎉", 100, "2026-05-20", { code: "USD", owner: owner2 }), closedDeal(6, "Won 🎉", 999, "2025-12-31"), closedDeal(7, "Won 🎉", 999, "2026-12-20"),
      closedDeal(8, "Lost", 10, "2026-03-31"), closedDeal(9, "Lost", 20, "2026-06-30", { owner: owner2 }), closedDeal(10, "Lost", 40, "2026-12-15"),
    ];
    const runWith = (all: typeof deals, owners: Param[] = [], set: Param = eur, rates: Param = { date: "2026-12-14", rates: { USD: 2 } }) =>
      runNode(wf, "Figures", { items: [{ json: {} }], nodes: { "What is filled": [{ json: { metrics: { items: [] } } }], Period: [{ json: period }], Settings: [{ json: set }], Owners: [{ json: { owners } }], Stages: [{ json: { stages } }],
        "Read won deals": [{ json: { data: byStage(all, stages.won) } }], "Read lost deals": [{ json: { data: byStage(all, stages.lost) } }], "Read open deals": [{ json: { data: byStage(all, stages.open) } }], "Read rates": [{ json: rates }] } });
    const table = (out: { json: Param }[], metric: string) => Object.fromEntries((out[0].json.rows as { metric: string; period: string; value: number }[]).filter((r) => r.metric === metric).map((r) => [r.period, r.value]));

    it("files Won and Lost under the first day of every quarter of the Fiscal Year, the quarter running as before; a foreign currency converts, a quarter with no deal sends 0", async () => {
      const out = await runWith(history);
      expect(table(out, "won")).toEqual({ "2026-01-01": 100, "2026-04-01": 250, "2026-07-01": 300, "2026-10-01": 400 });
      expect(table(out, "lost")).toEqual({ "2026-01-01": 10, "2026-04-01": 20, "2026-07-01": 0, "2026-10-01": 40 });
      // The year's figures are what they were: the four quarters add up to them.
      expect(table(out, "y-won")).toEqual({ "2026-01-01": 1050 });
      expect(table(out, "y-lost")).toEqual({ "2026-01-01": 70 });
      // The current quarter's rows come before every earlier one, so a call cut at its limit loses history first.
      const rows = out[0].json.rows as { metric: string; period: string }[];
      const lastCurrent = Math.max(...rows.map((r, i) => (["won", "lost", "pipeline"].includes(r.metric) && r.period === "2026-10-01" ? i : -1)));
      const firstEarlier = rows.findIndex((r) => ["won", "lost"].includes(r.metric) && r.period < "2026-10-01");
      expect(lastCurrent).toBeLessThan(firstEarlier);
      expect(rows.length).toBeLessThanOrEqual(12 + 6);
    });

    it("sends the history per owner, and 0 for an owner's quarter without a deal; nothing for an owner Attio showed no deal of", async () => {
      const owners = [{ owner: owner2, closedWon: "won-two", closedLost: "lost-two" }, { owner: "00000000-0000-4000-8000-0000000000dd", closedWon: "won-three" }];
      const out = await runWith(history, owners);
      expect(table(out, "won-two")).toEqual({ "2026-01-01": 0, "2026-04-01": 50, "2026-07-01": 0, "2026-10-01": 0 });
      expect(table(out, "lost-two")).toEqual({ "2026-01-01": 0, "2026-04-01": 20, "2026-07-01": 0, "2026-10-01": 0 });
      expect(table(out, "won-three")).toEqual({});
      expect(table(out, "won")["2026-04-01"]).toBe(250);
    });

    it("sends no 0 for any quarter when Attio showed no deal at all, and skips a figure whose slug was left as it came", async () => {
      const none = await runNode(wf, "Figures", { items: [{ json: {} }], nodes: { "What is filled": [{ json: { metrics: { items: [] } } }], Period: [{ json: period }], Settings: [{ json: eur }], Owners: [{ json: { owners: [] } }], Stages: [{ json: { stages } }], "Read won deals": [{ json: { data: [] } }], "Read lost deals": [{ json: { data: [] } }], "Read open deals": [{ json: { data: [] } }], "Read rates": [{ json: { date: "2026-12-14", rates: {} } }] } });
      expect(none[0].json.rows).toEqual([]);
      const skip = await runWith(history, [], { ...eur, closedLostMetric: "REPLACE-WITH-THE-CLOSED-LOST-METRIC-SLUG-OR-LEAVE-TO-SKIP" });
      expect(table(skip, "lost")).toEqual({});
      expect(Object.keys(table(skip, "won"))).toHaveLength(4);
    });

    it("stops for a past quarter's foreign deal when there is no rate, as for the quarter running", async () => {
      await expect(runWith(history, [], eur, { date: "2026-12-14", rates: {} })).rejects.toThrow(/No exchange rate for USD/);
    });

    it("sends earlier quarters again and reports a locked one as a proposed correction, not as a failure", async () => {
      const shaped = await runNode(wf, "Shape values", { items: [{ json: { rows: [{ metric: "won", period: "2026-01-01", value: 100 }, { metric: "won", period: "2026-10-01", value: 400 }] } }], nodes: { "What is filled": [{ json: { metrics: { items: [{ slug: "won", current: "2026-10-01", filled: ["2026-01-01", "2026-10-01"] }] } } }] } });
      expect((shaped[0].json.items as unknown[]).length).toBe(2); // the filled past quarter is not held back: it is rebuilt each run
      const answered = await runNode(wf, "Check the answers", { items: [{ json: { results: [{ status: "locked", metric: "won", period: "2026-01-01", detail: "locked" }, { status: "recorded", metric: "won", period: "2026-10-01" }] } }], nodes: { "Shape values": [{ json: { settled: 0, skipped: [] } }] } });
      expect(answered[0].json).toMatchObject({ recorded: 1, proposedAsCorrection: 1 });
    });
  });

  it("a plain-number worst case on a deal whose value has no currency stops the run in plain words", async () => {
    const bad = real(7, "Lead", 100, 50, null, false, "2026-12-20");
    (bad.values.value[0] as unknown as { currency_code: string | null }).currency_code = null;
    await expect(run([...deals, bad])).rejects.toThrow(/no currency_code/);
  });

  it("matches the stage titles exactly, emoji included, and prints the titles Attio has so they can be copied", async () => {
    const check = (st: Param) => runNode(wf, "Check stages", { items: [{ json: {} }], nodes: { Period: [{ json: { feed: [] } }], Stages: [{ json: { stages: st } }], "Read stages": [{ json: { data: ["Lead", "In Progress", "Won 🎉", "Lost"].map((title) => ({ title })) } }], Settings: [{ json: {} }], Owners: [{ json: { owners: [] } }] } });
    expect((await check(stages))[0].json.found).toEqual(["Lead", "In Progress", "Won 🎉", "Lost"]);
    await expect(check({ ...stages, won: ["Won"] })).rejects.toThrow(/It has: “Lead”, “In Progress”, “Won 🎉”, “Lost”/);
    // The request filters by the exact title; the emoji travels in JSON.
    const body = String(wf.nodes.find((n) => n.name === "Read won deals")!.parameters.jsonBody ?? wf.nodes.find((n) => n.name === "Read won deals")!.parameters.body);
    expect(body).toMatch(/\$or/);
  });
});
