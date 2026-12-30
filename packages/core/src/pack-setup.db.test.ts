// Setting up from a Pack against the real database (spec 0030, ticket 277; GLOSSARY: Pack, Derived Metric, Slot,
// Workflow Template, Workspace Limit): Metrics through createMetric within the Workspace Limit, Derived Metrics after
// their inputs, a dashboard with its Slots filled, a Workflow with its people picked; only Owners and Admins, only
// with an install of their own Workspace, and nothing made when anything asked for is refused.
import { startOptions } from "./pack-start";
import { setCloudOrganisationPool } from "./organisation-pool";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { createFeed, deleteFeed } from "./feeds";
import { installPackFile } from "./packs";
import { packSetupOptions, setUpFromPack } from "./pack-setup";
import { repoFile } from "./test/repo-file";
import { opened, workspace, hostedInstallation, organisationIdOf } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const pack = (name: string) => readFileSync(repoFile(`packs/${name}.pack.json`), "utf8");

async function withPack(name: string) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const install = await installPackFile(w.actor(sara), pack(name), { unsigned: true, assistantTexts: true });
  return { w, sara, install };
}
const metricsOf = async (ws: string) => opened("metrics", ws, (await db().from("metrics").select("id, slug, name, formula, sources, from_catalog_id, workflow_id").eq("workspace_id", ws).order("id")).data);
const count = async (table: string, ws: string) => (await db().from(table).select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count ?? 0;

describe("setting up Metrics from a Pack", () => {
  it("makes a Derived Metric after its inputs, from their entries, with its formula over their slugs", async () => {
    const { w, sara, install } = await withPack("online-shop");
    const options = await packSetupOptions(w.actor(sara), install);
    expect(options.entries.find((e) => e.key === "aov")).toMatchObject({ derived: true, inputs: ["revenue", "orders"] });
    const made = await setUpFromPack(w.actor(sara), install, { metrics: ["aov"] });
    expect(made.metrics.map((m) => m.name)).toEqual(["Orders", "Online revenue", "Average order value"]);
    const rows = await metricsOf(w.id);
    const by = new Map(rows.map((m) => [m.name, m]));
    expect(by.get("Average order value")!.formula).toBe(`{${by.get("Online revenue")!.slug}} / {${by.get("Orders")!.slug}}`);
    expect(by.get("Average order value")!.sources).toEqual([]);
    // Each records the entry it came from, of this install.
    const { data: entries } = await db().from("catalog_metrics").select("id, pack_key").eq("pack_install_id", install);
    const entryId = new Map((entries ?? []).map((e) => [e.pack_key as string, e.id as number]));
    expect(by.get("Orders")!.from_catalog_id).toBe(entryId.get("orders"));
    // Made as any new Metric: audited, no Submitter and so no Prompt unless asked.
    const { data: events } = await db().from("audit_events").select("kind").eq("workspace_id", w.id);
    expect(events!.filter((e) => e.kind === "metric.created")).toHaveLength(3);
    expect(events!.some((e) => e.kind === "pack.set_up")).toBe(true);
    expect(await count("tokens", w.id)).toBe(0);
    expect(await count("deliveries", w.id)).toBe(0);
  });

  it("sets up a formula over many Metrics: its length is that of the slugs they will get, not of the longest there could be", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const file = JSON.parse(pack("online-shop")) as { contents: { metrics: { key: string; metric: { formula?: string } }[] } };
    file.contents.metrics.find((m) => m.key === "aov")!.metric.formula = "({revenue} + {orders} + {sessions} + {revenue}) / {orders}";
    const install = await installPackFile(w.actor(sara), JSON.stringify(file), { unsigned: true, assistantTexts: true });
    const made = await setUpFromPack(w.actor(sara), install, { metrics: ["aov"] });
    expect(made.metrics.map((m) => m.name)).toContain("Average order value");
    expect((await metricsOf(w.id)).find((m) => m.name === "Average order value")!.formula).toContain("{sessions}");
  });

  it("fills the dashboard's Slots with the Metrics made, and refuses one left empty before making anything", async () => {
    const { w, sara, install } = await withPack("online-shop");
    await expect(setUpFromPack(w.actor(sara), install, { metrics: ["orders", "revenue"], dashboard: { key: "shop-weekly" } })).rejects.toThrow(/Fill the Slot “Average order value”/);
    expect(await count("metrics", w.id)).toBe(0);
    const made = await setUpFromPack(w.actor(sara), install, { metrics: ["aov", "conversion", "return-rate", "sessions", "happy-shoppers"], dashboard: { key: "shop-weekly", name: "Our week" }, workflow: { key: "monday-numbers", approvers: [] }, submitters: [sara] });
    expect(made.metrics).toHaveLength(7);
    const { data: d } = await db().from("dashboards").select("name").eq("id", made.dashboardId!).single();
    expect(d!.name).toBe("Our week");
    const { data: widgets } = await db().from("widgets").select("metric_ids").eq("dashboard_id", made.dashboardId!);
    const ids = new Set(made.metrics.map((m) => m.id));
    expect(widgets!.length).toBeGreaterThan(0);
    expect(widgets!.every((x) => (x.metric_ids as number[]).every((id) => ids.has(id)))).toBe(true);
    // The Metrics that take values take the Workflow and a Submitter; the Derived one neither.
    const rows = await metricsOf(w.id);
    expect(rows.filter((m) => !m.formula).every((m) => m.workflow_id === made.workflowId)).toBe(true);
    expect(rows.find((m) => m.formula)!.workflow_id).toBeNull();
    expect(await count("tokens", w.id)).toBe(6);
  });

  it("fills a Slot no entry made with a Metric the person sees, and never one they do not", async () => {
    const { w, sara, install } = await withPack("online-shop");
    const ben = await w.person("member");
    const bens = await w.metric(ben, { name: "Ben's sessions", period: "week" });
    const own = await w.metric(sara, { name: "Visits", period: "week" });
    const fills = [null, null, null, [own.id], [own.id], [bens.id]];
    await expect(setUpFromPack(w.actor(sara), install, { metrics: ["aov", "happy-shoppers"], dashboard: { key: "shop-weekly", fills } })).rejects.toThrow(/Metrics you see/);
    expect(await count("dashboards", w.id)).toBe(0);
    // Refused before anything is made: no Metric is left behind either.
    expect(await count("metrics", w.id)).toBe(2);
    const made = await setUpFromPack(w.actor(sara), install, { metrics: ["aov", "happy-shoppers"], dashboard: { key: "shop-weekly", fills: [null, null, null, [own.id], [own.id], [own.id]] } });
    expect(made.dashboardId).not.toBeNull();
  });

  it("asks for the Workflow's Approvers, members only, and makes nothing without them", async () => {
    const { w, sara, install } = await withPack("saas-metrics");
    const ada = await w.person("admin");
    const contact = await w.contact({ email: "c@example.test" });
    expect((await packSetupOptions(w.actor(sara), install)).workflows).toEqual([expect.objectContaining({ key: "monthly-close", approvers: 1 }), expect.objectContaining({ key: "quarter-close", approvers: 1 })]);
    await expect(setUpFromPack(w.actor(sara), install, { metrics: ["mrr"], workflow: { key: "monthly-close", approvers: [] } })).rejects.toThrow(/Pick each Approver/);
    await expect(setUpFromPack(w.actor(sara), install, { metrics: ["mrr"], workflow: { key: "monthly-close", approvers: [contact] } })).rejects.toThrow();
    expect(await count("metrics", w.id)).toBe(0);
    expect(await count("workflows", w.id)).toBe(0);
    const made = await setUpFromPack(w.actor(sara), install, { metrics: ["mrr"], workflow: { key: "monthly-close", name: "Close", approvers: [ada] } });
    const { data: wf } = await db().from("workflows").select("name, config").eq("id", made.workflowId!).single();
    expect(wf!.name).toBe("Close");
    expect(JSON.stringify(wf!.config)).toContain(ada);
  });
});

describe("what is asked for", () => {
  it("asks only members of the Workspace for values, and makes nothing for anyone else", async () => {
    const { w, sara, install } = await withPack("online-shop");
    const contact = await w.contact({ email: "c@example.test" });
    const other = await workspace("Other"); cleanups.push(other.cleanup);
    const zoe = await other.person("owner");
    for (const submitters of [[contact], [zoe], ["t-nobody"], [sara, sara, "a", "b", "c", "d", "e"]]) {
      await expect(setUpFromPack(w.actor(sara), install, { metrics: ["orders"], submitters })).rejects.toThrow();
    }
    expect(await count("metrics", w.id)).toBe(0);
    expect(await count("tokens", w.id)).toBe(0);
  });

  it("refuses a Derived entry computed from another Derived one, and a formula too long once it names real slugs", async () => {
    const { w, sara, install } = await withPack("online-shop");
    const entry = async (row: Record<string, unknown>) => {
      const { error } = await db().from("catalog_metrics").insert({ workspace_id: w.id, pack_install_id: install, category: "Shop", description: "", unit: "", unit_position: "after", format: "number", decimals: 0, period: "week", submission_rule: "overwrite", polarity: "higher", sources: [], aggregation: "none", ...row });
      if (error) throw new Error(error.message);
    };
    await entry({ name: "Twice the order value", pack_key: "twice-aov", formula: "{aov} * 2" });
    await expect(setUpFromPack(w.actor(sara), install, { metrics: ["twice-aov"] })).rejects.toThrow(/a Derived Metric itself/);
    // Inputs with names of 120 characters get slugs as long; a formula naming them often is refused before anything is made.
    for (const k of ["long-a", "long-b"]) await entry({ name: `${k} `.padEnd(120, "q"), pack_key: k, formula: null, aggregation: "sum", sources: ["web_form"] });
    await entry({ name: "Long sum", pack_key: "long-sum", formula: "{long-a} + {long-b} + {long-a} * {long-b} - {long-a}" });
    await expect(setUpFromPack(w.actor(sara), install, { metrics: ["long-sum"] })).rejects.toThrow(/longer than 500/);
    expect(await count("metrics", w.id)).toBe(0);
  });
});

describe("templates a Pack names (spec 0043)", () => {
  it("hands them to the page, and the Metrics made carry the key of their entry, a Derived one marked as taking no values", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const file = JSON.parse(pack("online-shop"));
    file.feeds = [{ template: "google-sheets", fills: ["orders", "revenue"] }];
    const install = await installPackFile(w.actor(sara), JSON.stringify(file), { unsigned: true, assistantTexts: true });
    const options = await packSetupOptions(w.actor(sara), install);
    expect(options.suggestedFeeds).toEqual([{ template: "google-sheets", fills: ["orders", "revenue"] }]);
    expect(options.templates.map((t) => t.id)).toContain("google-sheets");
    const made = await setUpFromPack(w.actor(sara), install, { metrics: ["aov"] });
    expect(made.metrics.map((m) => [m.key, m.takesValues])).toEqual([["orders", true], ["revenue", true], ["aov", false]]);
    // Installing and setting up made no Feed: the page only offers the download.
    expect((await db().from("feeds").select("person_id", { count: "exact", head: true }).eq("workspace_id", w.id)).count).toBe(0);
  });
  it("offers nothing for a Pack that names none", async () => {
    const { w, sara, install } = await withPack("github-repository");
    expect((await packSetupOptions(w.actor(sara), install)).suggestedFeeds).toEqual([]);
  });
});

describe("the Workspace Limit", () => {
  it("refuses a set-up that would go past it, before any Metric is made", async () => {
    const { w, sara, install } = await withPack("online-shop");
    // A limit of 1 has room for 2 for a while (spec 0029): three are refused, and none is made.
    await w.limit(1);
    await expect(setUpFromPack(w.actor(sara), install, { metrics: ["aov"] })).rejects.toThrow(/room is left for 2/);
    expect(await count("metrics", w.id)).toBe(0);
    expect((await packSetupOptions(w.actor(sara), install)).refusal).toBeNull();
    // Within its room it goes through, as any new Metric would, and then the page says no more fit.
    expect((await setUpFromPack(w.actor(sara), install, { metrics: ["orders", "revenue"] })).metrics).toHaveLength(2);
    expect((await packSetupOptions(w.actor(sara), install)).refusal).toMatch(/holds 2 Metrics/);
  });

  it("tells the form what a set-up would do to the plan, and agrees with what Set up then refuses", async () => {
    const { w, sara, install } = await withPack("online-shop");
    const asked = async (n: number) => {
      const keys = (await packSetupOptions(w.actor(sara), install)).entries.filter((e) => !e.derived).slice(0, n).map((e) => e.key);
      return setUpFromPack(w.actor(sara), install, { metrics: keys }).then(() => null, (e: Error) => e.message);
    };
    // No limit: nothing to say. A limit of 3 holds 3, and has room for 4 over it for a while (spec 0029).
    expect((await packSetupOptions(w.actor(sara), install)).room).toBeNull();
    await w.limit(3);
    await w.metric(sara, { name: "Already here" });
    const { room } = await packSetupOptions(w.actor(sara), install);
    expect(room).toMatchObject({ count: 1, limit: 3, left: 2, allowed: 3, graceDays: 14 });
    // The form's `allowed` is the largest set Set up accepts: one more is refused, in words, and nothing is made.
    expect(await asked(room!.allowed + 1)).toMatch(/Archive a Metric/);
    expect(await count("metrics", w.id)).toBe(1);
    expect(await asked(room!.allowed)).toBeNull();
    // Counts only: no name, no value, no person.
    expect(Object.keys(room!).sort()).toEqual(["allowed", "count", "facts", "graceDays", "help", "label", "left", "limit"]);
    // Without Ziffr Cloud there is nothing to sell, and no name is given.
    expect(room!.help).toEqual({ seePlans: false, ask: "Ask whoever runs this Ziffr to raise the limit." });
    expect(room!.facts).toEqual({ planName: null, workspace: { max: 3, count: 1 }, pool: null });
  });

  it("holds a trial to its 25 Metrics", async () => {
    const { w, sara, install } = await withPack("saas-metrics");
    await w.trial(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
    for (let i = 0; i < 24; i++) await w.metric(sara, { name: `M${i}` });
    await expect(setUpFromPack(w.actor(sara), install, { metrics: ["arpa"] })).rejects.toThrow(/A trial holds at most 25/);
    expect(await count("metrics", w.id)).toBe(24);
    expect((await packSetupOptions(w.actor(sara), install)).room).toMatchObject({ count: 24, limit: 25, label: null, left: 1, allowed: 1 });
  });
});

describe("who sets up", () => {
  it("is an Owner or Admin of the Workspace the Pack is installed in, never a Member, a key or another Workspace", async () => {
    const { w, install } = await withPack("online-shop");
    const ben = await w.person("member");
    const ada = await w.person("admin");
    await expect(setUpFromPack(w.actor(ben, "member"), install, { metrics: ["orders"] })).rejects.toThrow(/Only Owners and Admins/);
    const gus = await w.person("guest");
    await expect(setUpFromPack(w.actor(gus, "guest"), install, { metrics: ["orders"] })).rejects.toThrow(/Only Owners and Admins/);
    await expect(packSetupOptions(w.actor(ben, "member"), install)).rejects.toThrow(/Only Owners and Admins/);
    await expect(setUpFromPack({ ...w.actor(ada, "admin"), key: { id: 1 } } as never, install, { metrics: ["orders"] })).rejects.toThrow();
    const other = await workspace("Other"); cleanups.push(other.cleanup);
    const zoe = await other.person("owner");
    await expect(setUpFromPack(other.actor(zoe), install, { metrics: ["orders"] })).rejects.toThrow();
    await expect(packSetupOptions(other.actor(zoe), install)).rejects.toThrow();
    expect(await count("metrics", other.id)).toBe(0);
    expect((await setUpFromPack(w.actor(ada, "admin"), install, { metrics: ["orders"] })).metrics).toHaveLength(1);
  });

  it("takes only keys of this Starter Kit's entries and templates", async () => {
    const { w, sara, install } = await withPack("online-shop");
    for (const metrics of [["mrr"], ["__proto__"], ["constructor"], ["Orders"], Array.from({ length: 51 }, () => "orders")]) {
      await expect(setUpFromPack(w.actor(sara), install, { metrics })).rejects.toThrow(/Pick entries of this Starter Kit's Metric Catalog/);
    }
    await expect(setUpFromPack(w.actor(sara), install, { metrics: [], dashboard: { key: "saas-monthly" } })).rejects.toThrow(/Dashboard Templates/);
    await expect(setUpFromPack(w.actor(sara), install, { metrics: [], workflow: { key: "constructor", approvers: [] } })).rejects.toThrow(/Workflow Templates/);
    await expect(setUpFromPack(w.actor(sara), install, { metrics: [] })).rejects.toThrow(/Pick something/);
    expect(await count("metrics", w.id)).toBe(0);
  });
});

describe("a Feed as the Submitter", () => {
  it("makes it the Submitter of every Metric of the operations Pack, with the API Source on, and no one else asked", async () => {
    const { w, sara, install } = await withPack("ziffr-operations");
    const { id: feed } = await createFeed(w.actor(sara), "Ziffr usage");
    const options = await packSetupOptions(w.actor(sara), install);
    expect(options.feeds).toEqual([{ id: feed, name: "Ziffr usage" }]);
    const keys = options.entries.map((e) => e.key);
    const made = await setUpFromPack(w.actor(sara), install, { metrics: keys, feed, dashboard: { key: "ziffr-operations" } });
    expect(made.metrics).toHaveLength(keys.length);
    expect(made.dashboardId).not.toBeNull();
    // The Usage Feed sends by slug, and packages/feed-usage checks the slugs of this Starter Kit's names are its figures.
    const rows = await metricsOf(w.id);
    expect(new Set(rows.map((m) => m.slug)).size).toBe(keys.length);
    expect(rows.every((m) => m.slug === m.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""))).toBe(true);
    expect(rows.every((m) => (m.sources as string[]).includes("api"))).toBe(true);
    const { data: tokens } = await db().from("tokens").select("submitter_id").eq("workspace_id", w.id);
    expect(tokens).toHaveLength(keys.length);
    expect(new Set(tokens!.map((t) => t.submitter_id))).toEqual(new Set([feed]));
  });

  it("refuses a Feed of another Workspace, a deleted Feed and anything that is not a Feed, making nothing", async () => {
    const { w, sara, install } = await withPack("ziffr-operations");
    const other = await workspace("Other"); cleanups.push(other.cleanup);
    const zoe = await other.person("owner");
    const { id: theirs } = await createFeed(other.actor(zoe), "Theirs");
    const { id: gone } = await createFeed(w.actor(sara), "Gone");
    await deleteFeed(w.actor(sara), gone);
    for (const feed of [theirs, gone, sara, "nobody", 7 as unknown as string]) {
      await expect(setUpFromPack(w.actor(sara), install, { metrics: ["signups"], feed })).rejects.toThrow(/Feeds/);
    }
    expect(await count("metrics", w.id)).toBe(0);
    expect(await count("tokens", w.id)).toBe(0);
  });

  it("is for Owners and Admins only: a member cannot, and no one sees the Feeds' names through the options", async () => {
    const { w, sara, install } = await withPack("ziffr-operations");
    const { id: feed } = await createFeed(w.actor(sara), "Ziffr usage");
    const ben = await w.person("member");
    await expect(setUpFromPack(w.actor(ben, "member"), install, { metrics: ["signups"], feed })).rejects.toThrow();
    await expect(packSetupOptions(w.actor(ben, "member"), install)).rejects.toThrow();
    expect(await count("metrics", w.id)).toBe(0);
  });
});

describe("the Organisation's Metric Pool in the set-up", () => {
  it("shows its usage to an Organisation Admin, and tells any other Owner or Admin nothing of it, and no size that fits", async () => {
    const unhost = await hostedInstallation();
    const { w, sara, install } = await withPack("online-shop");
    cleanups.push(unhost); // after the Workspace's own cleanup: the setting stays while its Organisation exists
    const org = await organisationIdOf(w.id);
    const ada = await w.person("admin");
    await w.metric(sara, { name: "Already here" });
    await w.metric(sara, { name: "Another" });
    await setCloudOrganisationPool({ keyId: "test" } as never, org, 3);

    // An ordinary Admin of the Workspace: nothing of the Pool's usage is in what goes to the browser.
    const theirs = await packSetupOptions(w.actor(ada, "admin"), install);
    expect(theirs.room).toBeNull();
    expect(theirs.refusal).toBeNull();
    // Writing nothing tells them no size that fits: with room for 1, a kit of several is not refused here.
    const otto = await w.person("owner");
    const kit = { included: "ziffr/sales-forecast" } as const;
    const open = await startOptions(w.actor(otto), kit);
    expect(open.blocked).toBeNull();
    expect(open.room.metrics).toBeNull();
    expect((await packSetupOptions(w.actor(ada, "admin"), install)).refusal).toBeNull();
    // Making them is what the Pool refuses, with its size only.
    await expect(setUpFromPack(w.actor(ada, "admin"), install, { metrics: ["orders", "revenue"] })).rejects.toThrow(/used all 3 Metrics/);

    // Billing at the Organisation: a Billing Owner who is not an Admin reads no numbers, an Admin does.
    await db().from("organisation_admins").upsert({ organisation_id: org, person_id: sara }, { onConflict: "organisation_id,person_id" });
    vi.stubEnv("ZIFFR_BILLING_AT_ORGANISATION", "true");
    await db().from("organisation_billing").upsert({ organisation_id: org, billing_owner_id: otto }).throwOnError();
    expect((await db().rpc("organisation_effective_billing_owner", { p_org: org })).data).toBe(otto);
    await db().from("metrics").delete().eq("workspace_id", w.id);
    await w.metric(sara, { name: "One" });
    await w.metric(sara, { name: "Two" });
    expect((await packSetupOptions(w.actor(otto), install)).room).toBeNull();
    const mine = await packSetupOptions(w.actor(sara), install);
    expect(mine.room!.facts.pool).toEqual({ max: 3, left: 1 });
    expect(mine.room!.allowed).toBe(1);

    // Completely full, the preview says so before any question.
    await w.metric(sara, { name: "Three" });
    const full = await startOptions(w.actor(otto), kit);
    expect(full.blocked).toMatch(/^Your Organisation holds 3 Metrics in all its Workspaces and has no room for this Starter Kit\. It needs \d+\.$/);
    expect(full.limitHelp).toBeDefined();
    vi.unstubAllEnvs();
  });
});
