// Getting an n8n template for a Feed against the real database (spec 0043, ticket 5; GLOSSARY: Automation Template, Feed,
// Feed Key): only Owners and Admins, the file with this Ziffr's address and no key in it, the Feed made a Submitter of the
// Metrics, a Feed Key made only when asked and shown once, everything named checked before anything is made.
import { afterEach, describe, expect, it } from "vitest";
import { actorForSecret } from "./access-keys";
import { Forbidden, type FeedActor } from "./actor";
import { db } from "./db";
import { automationTemplateFor, feedTemplates, makeTemplates, zapierBlocksFor } from "./feed-template-download";
import { createFeed, listFeeds, submitFeedObservations } from "./feeds";
import { setFeedSchedule } from "./feed-schedule";
import { openRows } from "./sealed-columns";
import stripeShipped from "../../../docs/automations/stripe-feed.json";
import { DEMO_WORKSPACE_ID } from "./team";
import { opened, workspace } from "./test/db-fixtures";

const SITE = "https://ziffr.example.org";
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const sheets = () => feedTemplates().find((t) => t.id === "google-sheets")!.id;
const tokens = async (metricId: number) => (await db().from("tokens").select("id", { count: "exact", head: true }).eq("metric_id", metricId)).count ?? 0;
const settingsOf = (text: string) => (JSON.parse(text) as { nodes: { name: string; parameters: { assignments?: { assignments: { name: string; value: string }[] } } }[] }).nodes.find((n) => n.name === "Settings")!.parameters.assignments!.assignments;

/** The text without the start key each download makes for itself (flow-start.ts), so that any other bearer value shows. */
const noStartKey = (text: string) => text.replace(/Bearer [0-9a-f]{64}\b/g, "Bearer <start key>");

describe("the n8n template for some Metrics and a Feed", () => {
  it("puts this Ziffr's address in the file, makes the Feed a Submitter of each Metric and names them in a starter sheet, with no key", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" }); const b = await w.metric(sara, { name: "Attrition" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: sheets(), metrics: [a.id, b.id], feed: { name: "HR sheet" }, makeKey: false });
    expect(r.fileName).toBe("ziffr-google-sheets.json");
    expect(settingsOf(r.workflow).find((x) => x.name === "ziffrUrl")!.value).toBe(SITE);
    // Everything else is as shipped: still placeholders, and no key of any kind.
    expect(settingsOf(r.workflow).filter((x) => x.name !== "ziffrUrl").every((x) => x.value.startsWith("REPLACE-WITH-"))).toBe(true);
    expect(noStartKey(r.workflow)).not.toMatch(/zk_|Bearer [A-Za-z0-9]/);
    expect(r.key).toBeNull();
    // The next steps carry this person's own values, and never a key.
    const steps = r.next.steps.map((x) => x.text).join("\n");
    expect(steps).toContain(SITE);
    expect(steps).toContain("HR sheet");
    expect(steps).toContain(r.metrics[0].slug);
    expect(steps).toContain("ziffr-google-sheets.json");
    expect(r.next.steps.some((x) => x.link === "feeds")).toBe(true);
    expect(r.startSheet).toBe(`metric,value,period\n${r.metrics[0].slug},,\n${r.metrics[1].slug},,\n`);
    expect((await listFeeds(w.actor(sara))).map((f) => f.name)).toEqual(["HR sheet"]);
    expect(await tokens(a.id)).toBe(1);
    expect(await tokens(b.id)).toBe(1);
    // The Metric now takes values through the API, which is what a Feed sends.
    const { data: m } = await db().from("metrics").select("sources").eq("id", a.id).single();
    expect(m!.sources).toContain("api");
  });

  it("writes the chosen cells into the Settings node, one line per Metric, and refuses anything that is no cell before making anything", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" }); const b = await w.metric(sara, { name: "Attrition" });
    const ask = (cells: Record<number, { cell?: string; dates?: string; values?: string }>) =>
      automationTemplateFor(w.actor(sara), SITE, { template: sheets(), metrics: [a.id, b.id], feed: { name: "HR sheet" }, makeKey: false, sheet: { cells } });
    await expect(ask({ [a.id]: { cell: "={{ $env }}" } })).rejects.toThrow("is not one cell");
    await expect(ask({ [a.id]: { dates: "Plan!B3:M3", values: "Plan!B7:C7" } })).rejects.toThrow("not the same length");
    expect(await listFeeds(w.actor(sara))).toEqual([]);
    const r = await ask({ [a.id]: { cell: "'P&L 2026'!$c$4" } });
    expect(settingsOf(r.workflow).find((x) => x.name === `cell:${r.metrics[0].slug}`)!.value).toBe("'P&L 2026'!C4");
    expect(r.startSheet).toBeNull();
    expect(r.whereMissing).toEqual(["Sheet link or id", "Cells for Attrition"]);
  });

  it("makes a Feed Key only when asked, shows it once, writes it into the file and keeps it out of the audit event", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const { id: feedId } = await createFeed(w.actor(sara), "HR sheet");
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: sheets(), metrics: [a.id], feed: { id: feedId }, makeKey: true });
    expect(r.key!.secret).toMatch(/^zk_/);
    // A real Feed id (feed- and a uuid) gives one key and a check link on this address, and the last step carries it.
    expect(feedId).toMatch(/^feed-[0-9a-f-]{36}$/);
    expect(r.next.steps[r.next.steps.length - 1].text).toContain(`${SITE}/connectors/coming-in/feeds?check=${feedId}`);
    expect(r.next.steps.map((x) => x.text).join("\n")).not.toContain(r.key!.secret);
    expect((await db().from("access_keys").select("id").eq("feed_id", feedId)).data).toHaveLength(1);
    // The key is in the Authorization header of the nodes that call Ziffr and nowhere else in the file.
    const flow = JSON.parse(r.workflow) as { nodes: { parameters: Record<string, unknown> }[] };
    const holders = flow.nodes.filter((n) => JSON.stringify(n).includes(r.key!.secret));
    expect(holders.length).toBeGreaterThan(0);
    for (const n of holders) {
      expect(JSON.stringify(n.parameters)).toContain(`Bearer ${r.key!.secret}`);
      expect(JSON.stringify(n.parameters.url)).toContain("ziffrUrl");
      // The node follows no redirect with the key, and keeps its other options.
      expect(n.parameters.options).toMatchObject({ redirect: { redirect: { followRedirects: false } }, response: expect.anything() });
    }
    expect(r.workflow.split(r.key!.secret).length - 1).toBe(holders.length);
    expect(r.key!.expiresOn > new Date().toISOString().slice(0, 10)).toBe(true);
    expect(r.key!.expiresOn <= new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10)).toBe(true);
    // The key acts for that Feed: it may record values for the Metric and nothing else.
    expect(((await actorForSecret(r.key!.secret)) as FeedActor).feed).toBeTruthy();
    // The details are sealed at rest: read them as the app does.
    const events = await opened("audit_events", w.id, (await db().from("audit_events").select("id, kind, details").eq("workspace_id", w.id).eq("kind", "feed.template_downloaded")).data);
    expect(events).toHaveLength(1);
    expect(events[0].details).toEqual({ template: "google-sheets", tool: "n8n", metrics: 1, key: true });
    expect(JSON.stringify(events)).not.toContain(r.key!.secret);
    expect(JSON.stringify(events)).not.toContain("ziffrUrl");
  });

  it("keeps the change webhook's address on the Feed: shown when the public base is known, kept by the next file", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const input = { template: sheets(), metrics: [a.id], makeKey: false };
    const first = await automationTemplateFor(w.actor(sara), SITE, { ...input, feed: { name: "HR sheet" } }, SITE, "https://hooks.example.org/");
    expect(first.changeAddress).toMatch(/^https:\/\/hooks\.example\.org\/webhook\/google-sheets-[0-9a-f]{36}$/);
    expect(first.workflow).toContain(first.changeAddress!);
    const again = await automationTemplateFor(w.actor(sara), SITE, { ...input, feed: { id: first.feed.id } }, SITE, "https://hooks.example.org");
    expect(again.changeAddress).toBe(first.changeAddress);
    const [feed] = await listFeeds(w.actor(sara), "https://hooks.example.org");
    expect(feed.change_address).toBe(first.changeAddress);
    // Without a public base there is no address to show.
    expect((await listFeeds(w.actor(sara)))[0].change_address).toBeNull();
  });

  it("writes the address the bundled Automation reaches into the file only; the steps keep the site address", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: sheets(), metrics: [a.id], feed: { name: "HR sheet" }, makeKey: false }, "https://ziffr.internal:8443");
    expect(settingsOf(r.workflow).find((x) => x.name === "ziffrUrl")!.value).toBe("https://ziffr.internal:8443");
    expect(JSON.stringify(r.next)).not.toContain("ziffr.internal");
  });

  it("gives the run address and signing secret to an Owner's download, and nothing to anyone else", async () => {
    process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 92).toString("base64");
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const a = await w.metric(sara, { name: "Headcount" });
    const { id } = await createFeed(w.actor(sara), "HR sheet");
    const input = { template: sheets(), metrics: [a.id], feed: { id }, makeKey: false };
    const runs = async () => (await db().from("feed_runs").select("feed_id, workspace_id, url, secret").eq("feed_id", id)).data as { feed_id: string; workspace_id: string; url: string; secret: string }[];
    await expect(automationTemplateFor(w.actor(ben, "member"), SITE, input, SITE, "https://hooks.example.org")).rejects.toThrow(Forbidden);
    expect(await runs()).toEqual([]);
    const r = await automationTemplateFor(w.actor(sara), SITE, input, SITE, "https://hooks.example.org");
    const [row] = await openRows("feed_runs", w.actor(sara).workspaceId, await runs());
    expect(row.url).toMatch(/^https:\/\/hooks\.example\.org\/webhook\/ziffr-ask-/);
    expect(r.workflow).toContain(row.secret);
  });

  it("is for Owners and Admins only, never Members, Guests, keys or the demo", async () => {
    const w = await ws(); const sara = await w.person("owner"); const adam = await w.person("admin"); const ben = await w.person("member"); const gus = await w.person("guest");
    const own = await w.metric(ben, { name: "Ben's" });
    const input = { template: sheets(), metrics: [own.id], feed: { name: "X" }, makeKey: false };
    await expect(automationTemplateFor(w.actor(ben, "member"), SITE, input)).rejects.toThrow(Forbidden);
    await expect(automationTemplateFor(w.actor(gus, "guest"), SITE, input)).rejects.toThrow(Forbidden);
    await expect(automationTemplateFor({ ...w.actor(sara), key: { id: "1", scopes: ["metrics:read"] } } as never, SITE, input)).rejects.toThrow(Forbidden);
    await expect(automationTemplateFor({ personId: sara, workspaceId: DEMO_WORKSPACE_ID, role: "owner" }, SITE, input)).rejects.toThrow(Forbidden);
    expect(await listFeeds(w.actor(sara))).toEqual([]);
    // An Admin may, for a Metric whose Submitters they may change (an Owner's own or one shared to them as Editor).
    const mine = await w.metric(adam, { name: "Adam's" });
    expect((await automationTemplateFor(w.actor(adam, "admin"), SITE, { ...input, metrics: [mine.id] })).metrics).toHaveLength(1);
  });

  it("checks everything before making anything: Metrics that are not the person's, Derived ones, a Feed of another Workspace, a template not on the list", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const bens = await w.metric(ben, { name: "Ben's" });
    const mine = await w.metric(sara, { name: "Mine" });
    const derived = await w.metric(sara, { name: "Computed" });
    await db().from("metrics").update({ formula: `{${mine.slug}} * 2`, sources: [] }).eq("id", derived.id);
    const other = await ws(); const olga = await other.person("owner");
    const { id: foreign } = await createFeed(other.actor(olga), "Theirs");
    const ok = { template: sheets(), metrics: [mine.id], feed: { name: "Ours" }, makeKey: true };
    // Sara owns a Metric Ben made? No: Ben's is Ben's; an Admin or Owner is not an Editor of it by role.
    await expect(automationTemplateFor(w.actor(sara), SITE, { ...ok, metrics: [mine.id, bens.id] })).rejects.toThrow();
    await expect(automationTemplateFor(w.actor(sara), SITE, { ...ok, metrics: [derived.id] })).rejects.toThrow(/computed from other Metrics/);
    await expect(automationTemplateFor(w.actor(sara), SITE, { ...ok, feed: { id: foreign } })).rejects.toThrow(/this Workspace's Feeds/);
    for (const template of ["nope", "../../etc/passwd", "google-sheets-feed.json", ""]) {
      await expect(automationTemplateFor(w.actor(sara), SITE, { ...ok, template })).rejects.toThrow(/templates offered/);
    }
    // Nothing was made by any of those: no Feed, no Submitter, no key.
    expect(await listFeeds(w.actor(sara))).toEqual([]);
    expect(await tokens(mine.id)).toBe(0);
    const { count } = await db().from("access_keys").select("id", { count: "exact", head: true }).eq("workspace_id", w.id).not("feed_id", "is", null);
    expect(count).toBe(0);
  });

  it("refuses a list of Metrics that is empty, too long, has a repeat or holds something that is not an id, and an address it cannot write into a file", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara, { name: "M" });
    const base = { template: sheets(), feed: { name: "F" }, makeKey: false };
    for (const metrics of [[], Array.from({ length: 201 }, (_, i) => i + 1), [m.id, m.id], [0], [-1], [1.5], ["x" as never]]) {
      await expect(automationTemplateFor(w.actor(sara), SITE, { ...base, metrics })).rejects.toThrow(/Pick 1 to 200 Metrics/);
    }
    for (const site of ["", "ziffr.example.org", "javascript:alert(1)", `https://x.org/"`, "https://x.org/", "https://x.org y"]) {
      await expect(automationTemplateFor(w.actor(sara), site, { ...base, metrics: [m.id] })).rejects.toThrow(/address is not set/);
    }
    expect(await listFeeds(w.actor(sara))).toEqual([]);
  });

  it("offers every template of the list, and each one can be made", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara, { name: "M" });
    const { id } = await createFeed(w.actor(sara), "F");
    expect(feedTemplates().length).toBeGreaterThan(0);
    for (const t of feedTemplates()) {
      const r = await automationTemplateFor(w.actor(sara), SITE, { template: t.id, metrics: [m.id], feed: { id }, makeKey: false });
      expect(JSON.parse(r.workflow).nodes.length).toBeGreaterThan(3);
      expect(r.startSheet !== null).toBe(t.rows);
      const { data: kept } = await db().from("feed_expected_metrics").select("template_id").eq("feed_id", id);
      expect(kept).toEqual([{ template_id: t.id }]);
    }
  });
});

describe("the Make blueprint for some Metrics and a Feed", () => {
  it("has this Ziffr's address, the Metrics' slugs and the new key, and the audit event names the tool", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: makeTemplates()[0].id, tool: "make", metrics: [a.id], feed: { name: "Make" }, makeKey: true });
    expect(r.fileName).toBe("ziffr-make-send-values.blueprint.json");
    expect(r.workflow).toContain(`${SITE}/api/v1/feed/observations`);
    expect(r.workflow).toContain(r.metrics[0].slug);
    expect(r.workflow).toContain(`Bearer ${r.key!.secret}`);
    expect(r.workflow).toContain('"followRedirect": false');
    expect(await tokens(a.id)).toBe(1);
    const events = await opened("audit_events", w.id, (await db().from("audit_events").select("id, kind, details").eq("workspace_id", w.id).eq("kind", "feed.template_downloaded")).data);
    expect(events[0].details).toEqual({ template: "send-values", tool: "make", metrics: 1, key: true });
  });

  it("refuses a tool outside the closed set and an n8n template asked for as Make, before anything is made", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const base = { metrics: [a.id], feed: { name: "X" }, makeKey: false };
    await expect(automationTemplateFor(w.actor(sara), SITE, { ...base, template: makeTemplates()[0].id, tool: "zapier" as never })).rejects.toThrow("Pick n8n or Make.");
    await expect(automationTemplateFor(w.actor(sara), SITE, { ...base, template: sheets(), tool: "make" })).rejects.toThrow("Pick one of the templates offered.");
    expect(await listFeeds(w.actor(sara))).toEqual([]);
  });
});

describe("the Zapier copy blocks for some Metrics and a Feed", () => {
  it("holds this Ziffr's address and the slugs, a new key once and never in the audit event", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" }); const b = await w.metric(sara, { name: "Attrition" });
    const r = await zapierBlocksFor(w.actor(sara), SITE, { metrics: [a.id, b.id], feed: { name: "" }, makeKey: true });
    expect(r.feed.name).toBe("Zapier");
    expect(r.url).toBe(`${SITE}/api/v1/feed/observations`);
    const [auth, , once] = r.headers;
    expect(auth.value).toMatch(/^Bearer zk_/);
    expect(once.value).toBe(`zapier-${r.metrics[0].slug}-[record ID]`);
    // Valid JSON only once the placeholders are replaced, and then it names each Metric.
    expect(() => JSON.parse(r.data)).toThrow();
    const sent = JSON.parse(r.data.replace(/\[number for [a-z0-9-]+\]/g, "1")) as { items: { metric: string }[] };
    expect(sent.items.map((i) => i.metric)).toEqual(r.metrics.map((m) => m.slug));
    const events = await opened("audit_events", w.id, (await db().from("audit_events").select("id, kind, details").eq("workspace_id", w.id).eq("kind", "feed.zapier_blocks_made")).data);
    expect(events.map((e) => e.details)).toEqual([{ metrics: 2, key: true }]);
    expect(JSON.stringify(events)).not.toContain(auth.value.slice("Bearer ".length));
  });

  it("shows a placeholder without a key and is refused to a Member", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const a = await w.metric(sara, { name: "Headcount" });
    const input = { metrics: [a.id], feed: { name: "Zaps" }, makeKey: false };
    await expect(zapierBlocksFor(w.actor(ben, "member"), SITE, input)).rejects.toThrow(Forbidden);
    const r = await zapierBlocksFor(w.actor(sara), SITE, input);
    expect(r.headers[0].value).toBe("Bearer zk_your_feed_key");
    expect(r.key).toBeNull();
  });
});

// Only a template marked usesFeedSchedule follows the Feed's schedule; the monthly ones (Stripe, Shopify, ...) keep their own timing.

describe("the Feed's schedule in the file", () => {
  it("leaves the Schedule node of a template that has not opted in (a monthly one) as shipped, and says it runs on its own timing", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const { id: feedId } = await createFeed(w.actor(sara), "HR sheet");
    await setFeedSchedule(w.actor(sara), feedId, { schedule: { kind: "hourly" }, timeZone: "Europe/Berlin" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: "stripe", metrics: [a.id], feed: { id: feedId }, makeKey: false });
    const shipped = stripeShipped as unknown as N8n;
    expect(triggers(r.workflow)).toEqual(shipped.nodes.filter((n) => n.type === "n8n-nodes-base.scheduleTrigger"));
    expect(JSON.parse(r.workflow).settings?.timezone).toBe(shipped.settings?.timezone);
    expect(r.scheduleNote).toBeNull();
  });

  type N8n = { settings?: { timezone?: string }; connections: Record<string, unknown>; nodes: { name: string; type: string; parameters: { rule?: { interval: Record<string, unknown>[] } } }[] };
  const triggers = (text: string) => (JSON.parse(text) as N8n).nodes.filter((n) => n.type === "n8n-nodes-base.scheduleTrigger");

  it("sets the Schedule node's rule from the Feed's setting, on the parsed file, with the time zone and the node's name and connection", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const { id: feedId } = await createFeed(w.actor(sara), "HR sheet");
    // As shipped: once a day at 06:00 in the Workspace's time zone.
    const first = await automationTemplateFor(w.actor(sara), SITE, { template: sheets(), metrics: [a.id], feed: { id: feedId }, makeKey: false });
    expect(triggers(first.workflow)[0].parameters.rule).toEqual({ interval: [{ field: "days", daysInterval: 1, triggerAtHour: 6, triggerAtMinute: 0 }] });
    expect(triggers(first.workflow)[0].name).toBe("Every day at 06:00");
    expect(JSON.parse(first.workflow).settings.timezone).toBe("UTC");
    expect(first.scheduleNote).toBe("Every day at 06:00, UTC");

    await setFeedSchedule(w.actor(sara), feedId, { schedule: { kind: "weekdays", days: [1, 4], hour: 7, minute: 15 }, timeZone: "Europe/Berlin" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: sheets(), metrics: [a.id], feed: { id: feedId }, makeKey: false });
    const file = JSON.parse(r.workflow) as N8n;
    expect(triggers(r.workflow)[0].parameters.rule).toEqual({ interval: [{ field: "weeks", weeksInterval: 1, triggerAtDay: [1, 4], triggerAtHour: 7, triggerAtMinute: 15 }] });
    expect(file.settings!.timezone).toBe("Europe/Berlin");
    // The node starts the flow under its new name, and nothing points at the old one.
    const name = triggers(r.workflow)[0].name;
    expect(name).toBe("Mondays, Thursdays at 07:15");
    expect(Object.keys(file.connections)).toContain(name);
    expect(Object.keys(file.connections)).not.toContain("Every day at 9");
    expect(r.scheduleNote).toBe("Mondays, Thursdays at 07:15, Europe/Berlin");

    await setFeedSchedule(w.actor(sara), feedId, { schedule: { kind: "hourly" }, timeZone: null });
    expect(triggers((await automationTemplateFor(w.actor(sara), SITE, { template: sheets(), metrics: [a.id], feed: { id: feedId }, makeKey: false })).workflow)[0].parameters.rule)
      .toEqual({ interval: [{ field: "hours", hoursInterval: 1, triggerAtMinute: 0 }] });
  });

  it("leaves a second Schedule node that only keeps a webhook alive as it is", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Orders" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: "airtable", metrics: [a.id], feed: { name: "Airtable" }, makeKey: false });
    const nodes = triggers(r.workflow);
    expect(nodes).toHaveLength(2);
    expect(nodes.find((n) => n.name === "Keep the webhook alive")!.parameters.rule).toEqual({ interval: [{ field: "days", daysInterval: 1, triggerAtHour: 3 }] });
    expect(nodes.find((n) => n.name !== "Keep the webhook alive")!.parameters.rule!.interval[0].daysInterval).toBe(1);
  });

  it("gives the Zoho template the Feed's schedule (it opted in as shipped), with no Metric list and no key in the file", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Closed" });
    const { id: feedId } = await createFeed(w.actor(sara), "Zoho CRM");
    await setFeedSchedule(w.actor(sara), feedId, { schedule: { kind: "weekdays", days: [1], hour: 8, minute: 0 }, timeZone: "Europe/Berlin" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: "zoho-forecast", metrics: [a.id], feed: { id: feedId }, makeKey: false });
    const file = JSON.parse(r.workflow) as N8n;
    expect(triggers(r.workflow)).toHaveLength(1);
    expect(triggers(r.workflow)[0].parameters.rule).toEqual({ interval: [{ field: "weeks", weeksInterval: 1, triggerAtDay: [1], triggerAtHour: 8, triggerAtMinute: 0 }] });
    expect(triggers(r.workflow)[0].name).toBe("Mondays at 08:00");
    expect(Object.keys(file.connections)).toContain("Mondays at 08:00");
    expect(file.settings!.timezone).toBe("Europe/Berlin");
    expect(r.scheduleNote).toBe("Mondays at 08:00, Europe/Berlin");
    expect(noStartKey(r.workflow)).not.toMatch(/zk_|Bearer [A-Za-z0-9]/);
    // The Metrics are told by the Feed at run time (the figure of each), never written into the file.
    expect(r.workflow).not.toContain(r.metrics[0].slug);
  });

  it("gives the Salesforce template the Feed's schedule (it opted in as shipped), with no Metric list and no key in the file", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Closed" });
    const { id: feedId } = await createFeed(w.actor(sara), "Salesforce");
    await setFeedSchedule(w.actor(sara), feedId, { schedule: { kind: "weekdays", days: [1], hour: 8, minute: 0 }, timeZone: "Europe/Berlin" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: "salesforce-forecast", metrics: [a.id], feed: { id: feedId }, makeKey: false });
    const file = JSON.parse(r.workflow) as N8n;
    expect(triggers(r.workflow)).toHaveLength(1);
    expect(triggers(r.workflow)[0].parameters.rule).toEqual({ interval: [{ field: "weeks", weeksInterval: 1, triggerAtDay: [1], triggerAtHour: 8, triggerAtMinute: 0 }] });
    expect(triggers(r.workflow)[0].name).toBe("Mondays at 08:00");
    expect(Object.keys(file.connections)).toContain("Mondays at 08:00");
    expect(file.settings!.timezone).toBe("Europe/Berlin");
    expect(r.scheduleNote).toBe("Mondays at 08:00, Europe/Berlin");
    expect(noStartKey(r.workflow)).not.toMatch(/zk_|Bearer [A-Za-z0-9]/);
    // The Metrics are told by the Feed at run time (the figure of each), never written into the file.
    expect(r.workflow).not.toContain(r.metrics[0].slug);
  });

  it("gives the HubSpot template the Feed's schedule (it opted in as shipped), with no Metric list and no key in the file", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Closed" });
    const { id: feedId } = await createFeed(w.actor(sara), "HubSpot");
    await setFeedSchedule(w.actor(sara), feedId, { schedule: { kind: "weekdays", days: [1], hour: 8, minute: 0 }, timeZone: "Europe/Berlin" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: "hubspot-forecast", metrics: [a.id], feed: { id: feedId }, makeKey: false });
    const file = JSON.parse(r.workflow) as N8n;
    expect(triggers(r.workflow)).toHaveLength(1);
    expect(triggers(r.workflow)[0].parameters.rule).toEqual({ interval: [{ field: "weeks", weeksInterval: 1, triggerAtDay: [1], triggerAtHour: 8, triggerAtMinute: 0 }] });
    expect(triggers(r.workflow)[0].name).toBe("Mondays at 08:00");
    expect(Object.keys(file.connections)).toContain("Mondays at 08:00");
    expect(file.settings!.timezone).toBe("Europe/Berlin");
    expect(r.scheduleNote).toBe("Mondays at 08:00, Europe/Berlin");
    expect(noStartKey(r.workflow)).not.toMatch(/zk_|Bearer [A-Za-z0-9]/);
    // The Metrics are told by the Feed at run time (the figure of each), never written into the file.
    expect(r.workflow).not.toContain(r.metrics[0].slug);
  });

  it("gives the Pipedrive template the Feed's schedule (it opted in as shipped), with no Metric list and no key in the file", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Closed" });
    const { id: feedId } = await createFeed(w.actor(sara), "Pipedrive");
    await setFeedSchedule(w.actor(sara), feedId, { schedule: { kind: "weekdays", days: [1], hour: 8, minute: 0 }, timeZone: "Europe/Berlin" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: "pipedrive-forecast", metrics: [a.id], feed: { id: feedId }, makeKey: false });
    const file = JSON.parse(r.workflow) as N8n;
    expect(triggers(r.workflow)).toHaveLength(1);
    expect(triggers(r.workflow)[0].parameters.rule).toEqual({ interval: [{ field: "weeks", weeksInterval: 1, triggerAtDay: [1], triggerAtHour: 8, triggerAtMinute: 0 }] });
    expect(triggers(r.workflow)[0].name).toBe("Mondays at 08:00");
    expect(Object.keys(file.connections)).toContain("Mondays at 08:00");
    expect(file.settings!.timezone).toBe("Europe/Berlin");
    expect(r.scheduleNote).toBe("Mondays at 08:00, Europe/Berlin");
    expect(noStartKey(r.workflow)).not.toMatch(/zk_|Bearer [A-Za-z0-9]/);
    // The Metrics are told by the Feed at run time (the figure of each), never written into the file.
    expect(r.workflow).not.toContain(r.metrics[0].slug);
  });

  it("gives the Any system file one list of what is left, naming its empty step and a login that is not chosen yet", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Visitors" });
    const { id: feedId } = await createFeed(w.actor(sara), "Site");
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: "any", metrics: [a.id], feed: { id: feedId }, makeKey: false });
    const file = JSON.parse(r.workflow) as { nodes: { name: string; parameters: { content?: string }; credentials?: { httpHeaderAuth: { name: string } } }[] };
    expect(file.nodes.map((n) => n.name)).not.toContain("Read me");
    const start = file.nodes.find((n) => n.name === "Start here")!.parameters.content!;
    expect(start).toContain("**What is filled** and press **Connect to Header Auth**");
    expect(start).toContain("Put your system here");
    expect(start).toContain("**Something changed**: it needs a second login, **Ziffr change call**");
    expect(file.nodes.flatMap((n) => (n.credentials?.httpHeaderAuth.name.includes("Feed Key") ? [n.credentials.httpHeaderAuth.name] : []))).toEqual(Array(3).fill("Not set up yet: Ziffr Feed Key: Site"));
  });

  it("gives the Attio template the Feed's schedule (State mode), the credential slot and the Start here note, with no Metric list and no key in the file", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Pipeline" });
    const { id: feedId } = await createFeed(w.actor(sara), "Attio");
    await setFeedSchedule(w.actor(sara), feedId, { schedule: { kind: "weekdays", days: [1], hour: 8, minute: 0 }, timeZone: "Europe/Berlin" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: "attio-forecast", metrics: [a.id], feed: { id: feedId }, makeKey: false });
    const file = JSON.parse(r.workflow) as N8n;
    // The Attio webhook trigger is not a schedule: only the daily trigger follows the Feed.
    expect(triggers(r.workflow).map((t) => t.name)).toContain("Mondays at 08:00");
    expect(triggers(r.workflow).some((t) => /Every day at 6/.test(t.name))).toBe(false);
    expect(file.settings!.timezone).toBe("Europe/Berlin");
    expect(r.scheduleNote).toBe("Mondays at 08:00, Europe/Berlin");
    expect(r.workflow).toContain("Not set up yet: Ziffr Feed Key: Attio");
    expect(noStartKey(r.workflow)).not.toMatch(/zk_|Bearer [A-Za-z0-9]/);
    expect(r.workflow).not.toContain(r.metrics[0].slug);
  });

  it("gives Zapier the schedule as a note, and Make none (its blueprint does not follow it)", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const { id: feedId } = await createFeed(w.actor(sara), "Flow");
    await setFeedSchedule(w.actor(sara), feedId, { schedule: { kind: "days", every: 3, hour: 5, minute: 0 }, timeZone: "UTC" });
    const make = await automationTemplateFor(w.actor(sara), SITE, { template: "send-values", tool: "make", metrics: [a.id], feed: { id: feedId }, makeKey: false });
    expect(make.scheduleNote).toBeNull(); // a Make blueprint has no Schedule node and follows no Feed schedule yet
    const zap = await zapierBlocksFor(w.actor(sara), SITE, { metrics: [a.id], feed: { id: feedId }, makeKey: false });
    expect(zap.scheduleNote).toBe("Every 3 days at 05:00, UTC");
  });
});

describe("where the numbers are (sheet and tab)", () => {
  const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-aBcD";
  const settings = (text: string) => Object.fromEntries(settingsOf(text).map((x) => [x.name, x.value]));
  type Wf = { nodes: { name: string; type: string }[]; connections: Record<string, { main: { node: string }[][] }> };

  it("writes a pasted Google Sheets link as its id and the tab name into the file, keeps them with the Feed and reuses them on the next download", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const link = `https://docs.google.com/spreadsheets/d/${ID}/edit?gid=0#gid=0`;
    const first = await automationTemplateFor(w.actor(sara), SITE, { template: sheets(), metrics: [a.id], feed: { name: "HR sheet" }, makeKey: false, sheet: { id: link, tab: "  Ziffr numbers " } });
    expect(settings(first.workflow)).toMatchObject({ spreadsheetId: ID, sheetName: "Ziffr numbers" });
    expect(first.whereMissing).toEqual([]);
    // Nothing sent the second time: the Feed's own are written in again.
    const again = await automationTemplateFor(w.actor(sara), SITE, { template: sheets(), metrics: [a.id], feed: { id: first.feed.id }, makeKey: false });
    expect(settings(again.workflow)).toMatchObject({ spreadsheetId: ID, sheetName: "Ziffr numbers" });
    // Only the tab given: the sheet id stays, the tab changes.
    const tab = await automationTemplateFor(w.actor(sara), SITE, { template: sheets(), metrics: [a.id], feed: { id: first.feed.id }, makeKey: false, sheet: { tab: "Q2" } });
    expect(settings(tab.workflow)).toMatchObject({ spreadsheetId: ID, sheetName: "Q2" });
  });

  it("names what is still missing and leaves the REPLACE-WITH when nothing was given", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: sheets(), metrics: [a.id], feed: { name: "HR sheet" }, makeKey: false, sheet: { tab: "Numbers" } });
    expect(r.whereMissing).toEqual(["Sheet link or id"]);
    expect(settings(r.workflow).spreadsheetId).toMatch(/^REPLACE-WITH/);
  });

  it("writes the Excel workbook, sheet and table, and refuses a table name n8n or Excel could not take, before anything is made", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const input = { template: "excel", metrics: [a.id], makeKey: false };
    for (const table of ["=1+1", "{{ $env.SECRET }}", "two words", "1st"]) {
      await expect(automationTemplateFor(w.actor(sara), SITE, { ...input, feed: { name: "Nope" }, sheet: { table } })).rejects.toThrow(/table name/);
    }
    expect(await listFeeds(w.actor(sara))).toEqual([]);
    const first = await automationTemplateFor(w.actor(sara), SITE, { ...input, feed: { name: "Books" }, sheet: { id: "01ABCDEF!123456789", tab: "Values" } });
    expect(first.whereMissing).toEqual(["Table name"]);
    const again = await automationTemplateFor(w.actor(sara), SITE, { ...input, feed: { id: first.feed.id }, sheet: { table: "ZiffrValues" } });
    expect(settings(again.workflow)).toMatchObject({ workbookId: "01ABCDEF!123456789", sheetName: "Values", tableName: "ZiffrValues" });
    expect(again.whereMissing).toEqual([]);
  });

  it("is for Owners and Admins only", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const a = await w.metric(sara, { name: "Headcount" });
    await expect(automationTemplateFor(w.actor(ben, "member"), SITE, { template: sheets(), metrics: [a.id], feed: { name: "X" }, makeKey: false, sheet: { tab: "T" } })).rejects.toThrow(Forbidden);
  });

  it("puts a manual start beside the schedule in every n8n template, wired the same way, and none beside a webhook start", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    for (const t of feedTemplates()) {
      const r = await automationTemplateFor(w.actor(sara), SITE, { template: t.id, metrics: [a.id], feed: { name: `F ${t.id}` }, makeKey: false });
      const f = JSON.parse(r.workflow) as Wf;
      const manual = f.nodes.filter((n) => n.type === "n8n-nodes-base.manualTrigger");
      const sched = f.nodes.filter((n) => n.type === "n8n-nodes-base.scheduleTrigger" && !/alive/i.test(n.name));
      if (sched.length) {
        expect(manual, t.id).toHaveLength(1);
        expect(f.connections[manual[0].name].main[0].map((x) => x.node), t.id).toEqual(f.connections[sched[0].name].main[0].map((x) => x.node));
      }
    }
  });
});

describe("what the download fills in from the screen", () => {
  it("writes a new key into a Make blueprint, and none when no key is made", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const input = { tool: "make" as const, template: makeTemplates()[0].id, metrics: [a.id], feed: { name: "Make feed" } };
    const r = await automationTemplateFor(w.actor(sara), SITE, { ...input, makeKey: true });
    expect(r.workflow.split(r.key!.secret).length - 1).toBe(1);
    expect(r.workflow).toContain(`Bearer ${r.key!.secret}`);
    const none = await automationTemplateFor(w.actor(sara), SITE, { ...input, feed: { id: r.feed.id }, makeKey: false });
    expect(none.workflow).not.toMatch(/zk_/);
  });

  it("fills the sheet id and tab name, and refuses anything else before making a thing", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Headcount" });
    const input = { template: sheets(), metrics: [a.id], feed: { name: "HR sheet" }, makeKey: false };
    for (const sheet of [{ id: 'x"}],"nodes":[' }, { tab: "={{ $env.SECRET }}" }]) {
      await expect(automationTemplateFor(w.actor(sara), SITE, { ...input, sheet })).rejects.toThrow();
    }
    await expect(automationTemplateFor(w.actor(sara), SITE, { ...input, template: "stripe", figures: { [a.id]: "anything" } })).rejects.toThrow(/which figure/);
    expect(await listFeeds(w.actor(sara))).toEqual([]);
    const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcd";
    const r = await automationTemplateFor(w.actor(sara), SITE, { ...input, sheet: { id: `https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`, tab: "Numbers 2026" } });
    const values = settingsOf(r.workflow).map((x) => x.value);
    expect(values).toContain(id);
    expect(values).toContain("Numbers 2026");
    // A Feed made with a template updates as State, like one made with New Feed.
    expect((await db().from("feeds").select("update_mode").eq("person_id", r.feed.id).single()).data!.update_mode).toBe("state");
  });

  it("makes a State Feed that keeps a late note, counts a rerun once and replaces its own changed figure of a Metric that adds up", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Signups", submission_rule: "add" });
    const r = await automationTemplateFor(w.actor(sara), SITE, { template: sheets(), metrics: [a.id], feed: { name: "Signup sheet" }, makeKey: true });
    const feed = (await actorForSecret(r.key!.secret)) as FeedActor;
    const send = async (value: number) => (await submitFeedObservations(feed, [{ metric: r.metrics[0].slug, value, note: "Approximate: filed 3 days late" }]))[0];
    expect(await send(5)).toMatchObject({ status: "recorded", note: { saved: true } });
    expect(await send(5)).toMatchObject({ status: "unchanged", note: { saved: false } });
    // A State Feed replaces its own figure under every rule (spec 0110): 6, never 5 + 6.
    expect((await send(6)).status).not.toBe("refused");
    const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", a.id);
    expect((await opened("observations", w.id, data)).map((x) => Number(x.value))).toEqual([6]);
  });

  it("does not offer a monthly template for a Metric of another period", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "Weekly", period: "week" });
    await expect(automationTemplateFor(w.actor(sara), SITE, { template: "stripe", metrics: [a.id], feed: { name: "Billing" }, makeKey: false })).rejects.toThrow(/month/i);
    expect(await listFeeds(w.actor(sara))).toEqual([]);
  });
});
