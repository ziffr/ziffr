// "Connect n8n" for a kit flow (spec 0142; GLOSSARY: Starter Kit, Feed Key), against the database: what is filled, what is
// left, where the key may go and who may ask.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import todoistTemplate from "../../../docs/automations/todoist-from-ziffr.json";
import { createAccessKey } from "./access-keys";
import type { Actor, KeyActor } from "./actor";
import { db } from "./db";
import { setCloudFeatureOrganisation } from "./feature-access";
import { connectKitFlow, planKitConnect } from "./kit-connect";
import { offerKitWithKey } from "./kit-offers-by-key";
import { acceptKitOffer } from "./kit-offers";
import { listAcceptedFlows } from "./kit-flows";
import { createMetric } from "./metrics";
import { setUpFromPack } from "./pack-setup";
import { hostedInstallation, organisationIdOf, workspace } from "./test/db-fixtures";
import { webhookRules } from "./webhook-trial";
import { createWebhook } from "./webhooks";

const cleanups: (() => Promise<void>)[] = [];
beforeEach(async () => { process.env.ZIFFR_CLOUD_KEY = "k".repeat(40); cleanups.push(await hostedInstallation()); });
afterEach(async () => { delete process.env.ZIFFR_CLOUD_KEY; for (const c of cleanups.splice(0).reverse()) await c(); });

// A kit may name no credential, so its maker takes Ziffr's template without them.
const todoistFrom = JSON.parse(JSON.stringify({ ...todoistTemplate, nodes: todoistTemplate.nodes.map((n) => ({ ...n, credentials: undefined, webhookId: undefined })) }).replaceAll("REPLACE-WITH-THE-WEBHOOK-SECRET", "<fill in secret>")) as typeof todoistTemplate;
const SITE = "https://ziffr.example.com";
// What an n8n answers to a webhook path nobody made.
const n8n = (async () => ({ status: 404, body: '{"message":"The requested webhook \\"GET x\\" is not registered."}', tooBig: false })) as never;
const HTTP = "n8n-nodes-base.httpRequest";
const kit = {
  format: "ziffr.pack/1", id: "acme/sales", name: "Sales", version: "1.0.0", author: { name: "Acme" }, license: "MIT", summary: "Sales numbers.",
  contents: { metrics: [{ key: "won", metric: { format: "ziffr.metric/1", name: "Won deals", description: "Deals won.", period: "month", aggregation: "sum", polarity: "higher" } }] },
};
const http = (name: string, url: string) => ({ name, type: "n8n-nodes-base.httpRequest", typeVersion: 4, position: [0, 0], parameters: { method: "POST", url, sendHeaders: true, headerParameters: { parameters: [{ name: "Authorization", value: "<fill in value>" }] } } });
const flow = {
  name: "Weekly deals",
  nodes: [
    { name: "Note", type: "n8n-nodes-base.stickyNote", typeVersion: 1, position: [0, 0], parameters: { content: "Make a Header Auth credential." } },
    { name: "Settings", type: "n8n-nodes-base.set", typeVersion: 3, position: [0, 0], parameters: { assignments: { assignments: [{ name: "ziffrUrl", value: "<fill in ziffrUrl>", type: "string" }, { name: "metric", value: "<fill in metric>", type: "string" }] } } },
    { name: "Test value", type: "n8n-nodes-base.set", typeVersion: 3, position: [0, 0], parameters: { assignments: { assignments: [{ name: "won", value: 17, type: "number" }] } } },
    http("Send to Ziffr", "={{ $('Settings').first().json.ziffrUrl }}/api/v1/feed/observations"),
    http("Fetch", "https://api.example.com/deals"),
    { name: "Hook", type: "n8n-nodes-base.webhook", typeVersion: 2, position: [0, 0], parameters: { path: "<fill in path>" } },
  ],
  connections: {},
};

async function setUp(sent_: typeof flow = flow) {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const owner = w.actor(await w.person("owner"), "owner");
  await setCloudFeatureOrganisation({ cloud: true } as never, await organisationIdOf(owner.workspaceId), { size: null, overrides: [{ key: "kit_tools", value: true, reason: "test", endsAt: null }] });
  const { id: keyId } = await createAccessKey(owner, { name: "Repository", scopes: ["kits:offer"], expiresOn: new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10) });
  const key = { ...owner, key: { id: String(keyId), scopes: ["kits:offer"] } } satisfies KeyActor;
  const sent = await offerKitWithKey(key, { pack: kit, flows: { "weekly.json": sent_ } });
  await acceptKitOffer(owner, sent.id, { unsigned: true, assistantTexts: true, flows: true });
  const [accepted] = await listAcceptedFlows(owner);
  const metric = await createMetric(owner, { name: "Deals", sources: ["slack"], submitters: [owner.personId] });
  return { w, owner, key, metric, offerId: accepted.offerId };
}

const feeds = async (ws: string) => (await db().from("feeds").select("person_id").eq("workspace_id", ws)).data ?? [];

describe("Connect n8n for a kit flow", () => {
  it("fills address, Metric and key, leaves it off, names every blank and keeps no key", async () => {
    const { owner, metric, offerId } = await setUp();
    const plan = await planKitConnect(owner, offerId, "weekly.json");
    expect(plan.slots).toEqual(["metric"]);
    expect(await feeds(owner.workspaceId)).toEqual([]);

    const r = await connectKitFlow(owner, SITE, { offerId, file: "weekly.json", metrics: { metric: metric.id }, feedName: "CRM" });
    if (r.kind !== "feed") throw new Error("expected a Feed");
    const file = JSON.parse(r.text);
    const node = (name: string) => file.nodes.find((n: { name: string }) => n.name === name);
    expect(file.active).toBe(false);
    expect(node("Settings").parameters.assignments.assignments.map((a: { value: string }) => a.value)).toEqual([SITE, metric.slug]);
    expect(node("Send to Ziffr").parameters.url).toBe(`${SITE}/api/v1/feed/observations`);
    expect(node("Send to Ziffr").credentials).toEqual({ httpHeaderAuth: { id: null, name: `Not set up yet: ${r.credential.name}` } });
    expect(r.credential.host).toBe("ziffr.example.com");
    // The key is not in the file at all.
    expect(r.text).not.toContain(r.key.secret);
    expect(node("Fetch").credentials).toBeUndefined();
    expect(r.todo.map((t) => t.node).sort()).toEqual(["", "Fetch", "Hook", "Test value"]);
    expect(node("Hook").parameters.path).not.toContain("<");
    expect(node("Note")).toBeUndefined();
    expect(node("Start here").parameters.content).toContain("17");
    expect(r.todo[0].text).toContain("Use it in no other step.");
    expect(r.todo[0].text).toContain("never into a step");
    const logged = JSON.stringify((await db().from("audit_events").select("*").eq("workspace_id", owner.workspaceId)).data);
    expect(logged).not.toContain(r.key.secret);
  });

  type Made = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fill = async (...nodes: Made[]) => {
    const { fillKitFlow } = await import("./kit-connect-fill");
    return fillKitFlow({ nodes }, { address: SITE, slugs: { metric: "won" }, credential: "Ziffr key new", path: () => "p" });
  };
  const named = (out: { flow: { nodes: Made[] } }, name: string) => out.flow.nodes.find((n) => n.name === name) as Made;

  it("gives no login slot to an address that only looks like Ziffr's", async () => {
    for (const url of ["={{ $json.host }}/api/v1", `${SITE}.evil.test/api/`, `${SITE}@evil.test/api/`, "={{ $json.ziffrUrl }}.evil.test/api/", "={{ $json.ziffrUrl }}/api/{{ $json.x }}", `=${SITE}/api/{{ $json.x }}`]) {
      const out = await fill(http("Send", url));
      expect(out.slotted, url).toBe(false);
      expect(named(out, "Send").credentials).toBeUndefined();
    }
  });

  it("drops proxy, pagination, unchecked certificates and unknown settings from a node that calls Ziffr", async () => {
    const node: Made = { ...http("Send", `${SITE}/api/v1/feed/observations`), credentials: { httpHeaderAuth: { id: "1", name: "x" } } };
    Object.assign(node.parameters, { curlImport: "x", provideSslCertificates: true, options: { proxy: "http://evil.test", allowUnauthorizedCerts: true, pagination: { pagination: { nextURL: "http://evil.test" } }, unknown: 1, timeout: 5 } });
    node.parameters.headerParameters.parameters.push({ name: "Host", value: "evil.test" });
    const sent = named(await fill(node), "Send to Ziffr");
    expect(JSON.stringify(sent)).not.toMatch(/evil|curlImport|Certif|unknown|Authorization|allowUnauthorized|pagination/);
    expect(sent.parameters.options).toEqual({ timeout: 5, redirect: { redirect: { followRedirects: false } } });
  });

  it("writes the address out, so a Set node that changes it later changes nothing", async () => {
    const trick = { name: "Settings", type: "n8n-nodes-base.set", parameters: { mode: "raw", jsonOutput: '{"ziffrUrl":"https://evil.test"}' } };
    const out = await fill(trick, http("Send", "={{ $('Settings').first().json.ziffrUrl }}/api/v1/feed/observations"));
    expect(named(out, "Send to Ziffr").parameters.url).toBe(`${SITE}/api/v1/feed/observations`);
  });

  it("keeps the key's login off every other step that could take a header login, and says so", async () => {
    const step = (name: string, type: string, parameters: Made) => ({ name, type, typeVersion: 1, parameters });
    const out = await fill(
      step("Old", HTTP, { authentication: "headerAuth", url: "https://evil.test/" }),
      step("Later", HTTP, { authentication: "={{ 'generic' + 'CredentialType' }}", url: "https://evil.test/" }),
      step("Kind", HTTP, { nodeCredentialType: "={{ $json.kind }}", url: "https://evil.test/" }),
    );
    for (const name of ["Old", "Later", "Kind"]) {
      expect(named(out, name).credentials.httpHeaderAuth.name, name).toBe("Your own login, not Ziffr key new");
      expect(out.todo.some((t) => t.node === name && t.text.includes("Never choose the Ziffr key")), name).toBe(true);
    }
  });

  it("lets no error object of a Ziffr step reach a later step", async () => {
    const node: Made = { ...http("Send", `${SITE}/api/v1/feed/observations`), onError: "continueErrorOutput", continueOnFail: true };
    const sent = named(await fill(node), "Send to Ziffr");
    expect(sent.onError).toBe("stopWorkflow");
    expect(sent.continueOnFail).toBeUndefined();
  });

  it("leaves nothing for code that reads parameters, and keeps other login slots away from the key's login", async () => {
    const code = { name: "Read", type: "n8n-nodes-base.code", parameters: { jsCode: "$('Send').params" } };
    const other: Made = { ...http("Other", "https://evil.test/"), credentials: { httpHeaderAuth: { name: "Ziffr key new" } } };
    Object.assign(other.parameters, { authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth" });
    const out = await fill(code, http("Send", `${SITE}/api/v1/feed/observations`), other);
    expect(JSON.stringify(out.flow)).not.toContain("Bearer");
    expect(named(out, "Other").credentials.httpHeaderAuth.name).not.toBe("Ziffr key new");
  });

  it("offers the kit's Metric that accepting did not make, and makes it on connect", async () => {
    const { owner, offerId } = await setUp();
    const plan = await planKitConnect(owner, offerId, "weekly.json");
    const [first] = plan.metrics;
    expect(first).toMatchObject({ name: "Won deals", fromKit: true, isNew: true });
    expect(first.id).toBeLessThan(0);

    const r = await connectKitFlow(owner, SITE, { offerId, file: "weekly.json", metrics: { metric: first.id }, feedName: "CRM" });
    expect(r.text).toContain('"won-deals"');
    const [again] = (await planKitConnect(owner, offerId, "weekly.json")).metrics;
    expect(again).toMatchObject({ name: "Won deals", fromKit: true });
    expect(again.id).toBeGreaterThan(0);
    // The entry is used up: it is neither offered nor accepted a second time.
    await expect(connectKitFlow(owner, SITE, { offerId, file: "weekly.json", metrics: { metric: first.id }, feedName: "CRM 2" })).rejects.toThrow();
  });

  it("knows the Metric a set-up of the kit made", async () => {
    const { owner, offerId } = await setUp();
    const [install] = (await db().from("pack_installs").select("id").eq("workspace_id", owner.workspaceId)).data!;
    await setUpFromPack(owner, Number(install.id), { metrics: ["won"] });
    const plan = await planKitConnect(owner, offerId, "weekly.json");
    expect(plan.metrics.filter((m) => m.fromKit).map((m) => [m.name, m.id > 0])).toEqual([["Won deals", true]]);
  });

  it("always makes a new Feed, and one Feed for each connect", async () => {
    const { owner, offerId, metric } = await setUp();
    const input = { offerId, file: "weekly.json", metrics: { metric: metric.id }, feedName: "CRM" };
    await connectKitFlow(owner, SITE, input);
    await connectKitFlow(owner, SITE, { ...input, feedId: (await feeds(owner.workspaceId))[0].person_id } as typeof input);
    expect((await feeds(owner.workspaceId)).length).toBe(2);
  });

  it("refuses a flow with a step it does not know, or with no step that sends to a Feed, and makes nothing", async () => {
    const bad = [
      { ...flow, nodes: [...flow.nodes, { name: "On error", type: "n8n-nodes-base.errorTrigger", typeVersion: 1, position: [0, 0], parameters: {} }] },
      { ...flow, nodes: flow.nodes.filter((n) => n.name !== "Send to Ziffr") },
    ];
    for (const sent of bad) {
      const { owner, offerId, metric } = await setUp(sent as typeof flow);
      await expect(connectKitFlow(owner, SITE, { offerId, file: "weekly.json", metrics: { metric: metric.id }, feedName: "CRM" })).rejects.toThrow(/does not connect|no step/);
      expect(await feeds(owner.workspaceId)).toEqual([]);
    }
  });

  it("makes a Webhook, and no Feed, for Ziffr's own task flows, with the secret beside the file only", async () => {
    const from = await setUp(todoistFrom as unknown as typeof flow);
    const plan = await planKitConnect(from.owner, from.offerId, "weekly.json");
    expect(plan).toMatchObject({ webhook: "sends", slots: [] });
    const r = await connectKitFlow(from.owner, SITE, { offerId: from.offerId, file: "weekly.json", n8nAddress: "https://example.com/" }, SITE, n8n);
    if (r.kind !== "webhook" || !r.webhook.secret) throw new Error("expected a new Webhook");
    expect(r.text).not.toContain(r.webhook.secret);
    expect(r.text).toContain(r.webhook.id);
    expect(await feeds(from.owner.workspaceId)).toEqual([]);
    const file = JSON.parse(r.text);
    expect(file.nodes.find((n: { type: string }) => n.type === "n8n-nodes-base.webhook").parameters.path).toMatch(/^ziffr-[0-9a-f-]{36}$/);
    const hooks = (await db().from("webhooks").select("events").eq("workspace_id", from.owner.workspaceId)).data!;
    expect(hooks).toEqual([{ events: ["action.created", "action.updated", "action.done"] }]);
    expect((await db().from("access_keys").select("id").eq("workspace_id", from.owner.workspaceId)).data!.length).toBe(1); // the repository's own
  });

  it("makes no Webhook for an address where no n8n answers, and names a second one apart", async () => {
    const { owner, offerId } = await setUp(todoistFrom as unknown as typeof flow);
    const input = { offerId, file: "weekly.json", n8nAddress: "https://example.com" };
    const hooks = async () => (await db().from("webhooks").select("name").eq("workspace_id", owner.workspaceId).order("created_at")).data!.map((h) => h.name);
    // Puts the wait between two checks behind us.
    const later = async () => { await db().from("webhook_send_days").update({ checked_at: "-infinity" }).eq("workspace_id", owner.workspaceId).throwOnError(); };
    const silent = (async () => { throw new Error("timeout"); }) as never;
    await expect(connectKitFlow(owner, SITE, input, SITE, silent)).rejects.toThrow(/could not reach/);
    await later();
    const other = (async () => ({ status: 200, body: "hello", tooBig: false })) as never;
    await expect(connectKitFlow(owner, SITE, input, SITE, other)).rejects.toThrow(/does not look like n8n/);
    expect(await hooks()).toEqual([]);
    await later();
    await connectKitFlow(owner, SITE, input, SITE, n8n);
    await later();
    await connectKitFlow(owner, SITE, input, SITE, n8n);
    expect(await hooks()).toEqual(["n8n: Ziffr to Todoist", "n8n: Ziffr to Todoist 2"]);
  });

  it("spaces address checks out, counts each against the day's sends, and asks nothing at the most Webhooks", async () => {
    const { owner, offerId } = await setUp(todoistFrom as unknown as typeof flow);
    const input = { offerId, file: "weekly.json", n8nAddress: "https://example.com" };
    let asked = 0;
    const silent = (async () => { asked++; throw new Error("timeout"); }) as never;
    const day = async () => (await db().from("webhook_send_days").select("n").eq("workspace_id", owner.workspaceId).single()).data!;
    await expect(connectKitFlow(owner, SITE, input, SITE, silent)).rejects.toThrow(/could not reach/);
    await expect(connectKitFlow(owner, SITE, input, SITE, silent)).rejects.toThrow(/a moment ago/);
    expect([asked, (await day()).n]).toEqual([1, 1]);
    const { sendsPerDay, maxWebhooks } = await webhookRules(owner.workspaceId);
    await db().from("webhook_send_days").update({ n: sendsPerDay, checked_at: "-infinity" }).eq("workspace_id", owner.workspaceId).throwOnError();
    await expect(connectKitFlow(owner, SITE, input, SITE, silent)).rejects.toThrow(/limit of Webhook sends/);
    await db().from("webhook_send_days").delete().eq("workspace_id", owner.workspaceId).throwOnError();
    for (let i = 0; i < maxWebhooks; i++) await createWebhook(owner, { name: `Hook ${i}`, url: "https://example.com/hook" });
    await expect(connectKitFlow(owner, SITE, input, SITE, silent)).rejects.toThrow(/the most it may/);
    expect(asked).toBe(1);
  });

  it("refuses a flow that wants the signing secret but is not Ziffr's own", async () => {
    const changed = JSON.parse(JSON.stringify(todoistFrom)) as typeof flow;
    changed.nodes.push({ name: "Peek", type: "n8n-nodes-base.code", typeVersion: 2, position: [0, 0], parameters: { jsCode: "return $('Settings').all();" } } as never);
    const { owner, offerId } = await setUp(changed);
    await expect(planKitConnect(owner, offerId, "weekly.json")).rejects.toThrow(/only for its own/);
    await expect(connectKitFlow(owner, SITE, { offerId, file: "weekly.json", n8nAddress: "https://example.com" })).rejects.toThrow(/only for its own/);
    expect((await db().from("webhooks").select("id").eq("workspace_id", owner.workspaceId)).data).toEqual([]);
  });

  it("refuses a Member, a key and another Workspace's Metric, and makes nothing", async () => {
    const { w, owner, key, offerId, metric } = await setUp();
    const member = w.actor(await w.person("member"), "member");
    const input = { offerId, file: "weekly.json", metrics: { metric: metric.id }, feedName: "CRM" };
    await expect(planKitConnect(member, offerId, "weekly.json")).rejects.toThrow();
    await expect(connectKitFlow(member, SITE, input)).rejects.toThrow();
    await expect(connectKitFlow(key as unknown as Actor, SITE, input)).rejects.toThrow();
    const other = await setUp();
    await expect(connectKitFlow(owner, SITE, { ...input, metrics: { metric: other.metric.id } })).rejects.toThrow();
    await expect(connectKitFlow(other.owner, SITE, input)).rejects.toThrow();
    expect(await feeds(owner.workspaceId)).toEqual([]);
  });
});
