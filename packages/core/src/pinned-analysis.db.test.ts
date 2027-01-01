// A pinned analysis against the real database (spec 0100 ticket 7b; GLOSSARY: Pinned Analysis, Widget, Offered Metric, Snapshot): that a
// result over own, offered and mixed inputs is pinned as its recipe only, that what a browser sends is checked, that the Offer is
// looked at again on every read (a member is told it ended, anyone else is told nothing), and that a Snapshot keeps the numbers for
// members only, sealed and marked. Every refusal is paired with a call that succeeds, so each test can fail.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused, type KeyActor } from "./actor";
import { actorForSecret, createAccessKey } from "./access-keys";
import { addWidgetWithKey, getDashboardWithKey, listDashboardsWithKey } from "./api-dashboards";
import { runPicker } from "./analysis-picker";
import { createViewLink, openViewLink } from "./view-links";
import { placeWidget, saveToPool, updateWidget } from "./dashboards";
import { db } from "./db";
import { offeredTiles } from "./offered-dashboards";
import { readOfferedMetrics } from "./offered-metrics";
import { must, offeredSetup, SECRET_NAME, type OfferedSetup } from "./test/offered-fixtures";
import { openSnapshot, showSnapshot, takeSnapshot } from "./snapshots";
import { openOne } from "./sealed-columns";
import { widgetMetricIds } from "./widget-metrics";
import { forgetWorkspaceKey } from "./workspace-keys";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import type { Widget } from "./types";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 93).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const size of planSizes.splice(0)) await db().from("feature_access_sizes").delete().eq("size", size);
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);

type S = OfferedSetup;
// The analyses here are paid ones, so the Workspace gets a plan that includes them (ticket 3126); the gate has its own tests.
const planSizes: string[] = [];
const live = async () => {
  const s = await offeredSetup(cleanups);
  await s.offer();
  const size = `pinned ${crypto.randomUUID().slice(0, 8)}`;
  planSizes.push(size);
  await setCloudFeatureSize({ cloud: true }, { size, values: { analyses_basic: true, analyses_paid: true } });
  for (const account of new Set([s.person, s.maker, s.member, s.owner].filter((x): x is string => typeof x === "string"))) await setCloudFeatureAccount({ cloud: true }, { account, size, overrides: [] });
  return s;
};
const spec = (recipe: unknown) => ({ type: "spec" as const, template: "analysis" as const, metricIds: [], settings: { analysis: recipe } as never });
const mixed = (s: S) => ({ entry: "correlation", slots: { first: [s.own.id], second: [s.metric.id] }, settings: {} });
const pooled = async () => ((await must(db().from("widgets").select("id").eq("saved", true).order("id", { ascending: false }).limit(1)))![0] as { id: number }).id;
const row = async (id: number) => { const raw = (await must(db().from("widgets").select("*").eq("id", id).single())) as unknown as Widget & { workspace_id: string }; return (await openOne("widgets", raw.workspace_id, raw)) as unknown as Widget; };
const end = (s: S) => must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id));

describe("pinning an analysis result", () => {
  it("is offered for every Method, an offered input and what-if included, with the recipe only", async () => {
    const s = await live();
    const run = await runPicker(s.mine, { entry: "what-if", slots: { metric: [s.metric.id], others: [s.own.id] }, settings: { percent: 10 } });
    // The Metric is not on the canvas, so the run may say so; what matters is that nothing refuses it for being offered.
    expect(JSON.stringify(run)).not.toContain("assumptions of its own");
    const pair = await runPicker(s.mine, { entry: "correlation", slots: { first: [s.own.id], second: [s.metric.id] } });
    if (pair.ok) {
      expect(pair.widget?.template).toBe("analysis");
      expect(pair.widget?.analysis).toEqual({ entry: "correlation", slots: { first: [s.own.id], second: [s.metric.id] }, settings: {} });
      expect(JSON.stringify(pair.widget)).not.toContain(SECRET_NAME);
    }
    const own = await runPicker(s.mine, { entry: "usual", slots: { metric: [s.own.id] } });
    expect(own.ok && own.widget?.template).toBe("analysis");
  });

  it("places and saves one over own, offered and mixed inputs, storing the recipe and the Metric ids, never a result", async () => {
    const s = await live();
    for (const recipe of [{ entry: "usual", slots: { metric: [s.own.id] }, settings: {} }, { entry: "usual", slots: { metric: [s.metric.id] }, settings: {} }, mixed(s)]) {
      const w = await row(await placeWidget(s.mine, s.board, spec(recipe)));
      expect(w.template).toBe("analysis");
      // The result kept for a plan that ends is the saver's alone; the recipe itself is stored without one.
      const { kept, ...stored } = w.settings.analysis as Record<string, unknown>;
      void kept;
      expect(stored).toEqual(recipe);
      expect(widgetMetricIds(w.metric_ids, w.settings).sort()).toEqual([...new Set(Object.values(recipe.slots).flat())].sort());
      expect(JSON.stringify({ ...w.settings, analysis: stored })).not.toMatch(/takeaway|notes|\d{3,}\.\d/);
    }
    await saveToPool(s.mine, spec(mixed(s)), "Mixed");
  });

  it("checks what a browser sends: no recipe, an unknown Method, a Metric that was never offered, a hidden one, extra keys", async () => {
    const s = await live();
    await expect(placeWidget(s.mine, s.board, { type: "spec", template: "analysis", metricIds: [s.own.id], settings: {} })).rejects.toBeInstanceOf(Forbidden);
    await expect(placeWidget(s.mine, s.board, spec({ entry: "nope", slots: {}, settings: {} }))).rejects.toBeInstanceOf(Refused);
    const never = await s.src.metric(s.owner);
    await expect(placeWidget(s.mine, s.board, spec({ entry: "usual", slots: { metric: [never.id] }, settings: {} }))).rejects.toBeInstanceOf(Forbidden);
    // Control: the same call over the offered Metric works, and an extra key in the recipe is dropped.
    const id = await placeWidget(s.mine, s.board, spec({ ...mixed(s), smuggled: "x" }));
    expect((await row(id)).settings.analysis).toEqual(mixed(s));
    // Other views keep no recipe.
    const line = await placeWidget(s.mine, s.board, { type: "spec", template: "line", metricIds: [s.own.id], settings: { analysis: mixed(s) } as never });
    expect((await row(line)).settings.analysis).toBeUndefined();
  });

  it("stays a pinned analysis, and no other view becomes one", async () => {
    const s = await live();
    const id = await placeWidget(s.mine, s.board, spec(mixed(s)));
    await expect(updateWidget(s.mine, id, { template: "line" })).rejects.toBeInstanceOf(Refused);
    const line = await placeWidget(s.mine, s.board, { type: "spec", template: "line", metricIds: [s.own.id], settings: {} });
    await expect(updateWidget(s.mine, line, { template: "analysis" })).rejects.toBeInstanceOf(Refused);
    // Control: a rename and new settings without a recipe keep the recipe.
    await updateWidget(s.mine, id, { title: "Mine", settings: {} });
    expect((await row(id)).settings.analysis).toEqual(mixed(s));
  });
});

describe("what is read of a pinned analysis", () => {
  it("tells a member the Offer ended, and a Guest, a link and a key nothing different from never offered", async () => {
    const s = await live();
    const id = await placeWidget(s.mine, s.board, spec(mixed(s)));
    const w = await row(id);
    const ids = widgetMetricIds(w.metric_ids, w.settings);
    expect((await offeredTiles(s.mine, ids, "member"))![s.metric.id].state).toBe("available");
    const guest = await s.person("guest");
    expect((await offeredTiles(s.actor(guest, "guest"), ids, "member"))![s.metric.id]).toEqual({ state: "not_available" });
    expect((await offeredTiles(s.mine, ids, "beyond"))![s.metric.id]).toEqual({ state: "not_available" });
    await end(s);
    const gone = (await offeredTiles(s.mine, ids, "member"))![s.metric.id];
    expect(gone).toEqual({ state: "no_longer_available" });
    expect(JSON.stringify(gone)).not.toContain(SECRET_NAME);
  });

  it("keeps the numbers in a Snapshot for members only, sealed and marked as offered, and gives a View Link none", async () => {
    const s = await live();
    await placeWidget(s.mine, s.board, spec(mixed(s)));
    const id = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" });
    await showSnapshot(s.mine, id);
    const frozen = (await must(db().from("dashboard_snapshots").select("frozen").eq("id", id).single()))!.frozen as { includesOffered?: boolean };
    expect(frozen.includesOffered).toBe(true);
    expect(JSON.stringify(frozen)).not.toContain(SECRET_NAME);
    expect(JSON.stringify(await openSnapshot(s.mine, id, { asPerson: true }))).toContain(SECRET_NAME);
    const token = await createViewLink(s.mine, "dashboard", s.board, { label: "S", expires: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10), frozen: true, snapshotId: id });
    const link = JSON.stringify(await openViewLink(token));
    expect(link).not.toContain(SECRET_NAME);
    expect(link).not.toContain("Source dept");
    expect(link).not.toContain('"offered"');
    // A link shows only widgets whose every Metric it shows, so the pinned analysis is left out whole: no body, no series, no title.
    expect(link).not.toContain(`"id":${s.metric.id},`);
    expect(link).not.toContain('"template":"analysis"');
    forgetWorkspaceKey(s.target);
  });
});

describe("the title of a pinned analysis", () => {
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const none = (artifact: unknown) => {
    const json = JSON.stringify(artifact);
    expect(json).not.toContain(SECRET_NAME);
    expect(json).not.toContain("Source dept");
  };
  it("never keeps the name of an offered input or its source: the default title and a typed one both become the generic question", async () => {
    const s = await live();
    await saveToPool(s.mine, spec(mixed(s)), `What moves ${SECRET_NAME}?`);
    const pool = await row(await pooled());
    expect(pool.title).not.toContain(SECRET_NAME);
    expect(pool.title).toBeTruthy();
    const placed = await row(await placeWidget(s.mine, s.board, { ...spec(mixed(s)), title: `Quarterly ${SECRET_NAME.toUpperCase()}` } as never));
    expect(placed.title).not.toMatch(/zebra/i);
    // The source Workspace's name is no better.
    const bySource = await row(await placeWidget(s.mine, s.board, { ...spec(mixed(s)), title: "From Source dept" } as never));
    expect(bySource.title).not.toContain("Source dept");
    // Control: words of the person's own that name nothing offered stay.
    const own = await row(await placeWidget(s.mine, s.board, { ...spec({ entry: "usual", slots: { metric: [s.own.id] }, settings: {} }), title: "Board pack check" } as never));
    expect(own.title).toBe("Board pack check");
    // A rename cannot put the name back.
    await updateWidget(s.mine, placed.id, { title: `Now about ${SECRET_NAME}` });
    expect((await row(placed.id)).title).not.toContain(SECRET_NAME);
    // Nowhere it is read as someone else: live and frozen View Link, a Snapshot, a key.
    none(await openViewLink(await createViewLink(s.mine, "dashboard", s.board, { label: "L", expires: day(5), frozen: false })));
    none(await openViewLink(await createViewLink(s.mine, "dashboard", s.board, { label: "F", expires: day(5), frozen: true })));
    const snap = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" });
    await showSnapshot(s.mine, snap);
    none((await must(db().from("dashboard_snapshots").select("frozen").eq("id", snap).single()))!.frozen);
    const secret = (await createAccessKey(s.mine, { name: "P", scopes: ["metrics:read", "dashboards:read"], expiresOn: day(5) })).secret;
    none(await getDashboardWithKey((await actorForSecret(secret)) as KeyActor, s.board));
    // The stored title is all a Guest's frame reads, and a withdrawn Offer leaves nothing behind.
    await end(s);
    expect((await row(placed.id)).title).not.toContain(SECRET_NAME);
  });
});

describe("a pooled pinned analysis", () => {
  it("is placed from the Pool over an offered and a mixed recipe, and a saved one over too many offered inputs is refused", async () => {
    const s = await live();
    for (const recipe of [{ entry: "usual", slots: { metric: [s.metric.id] }, settings: {} }, mixed(s)]) {
      await saveToPool(s.mine, spec(recipe), "Pooled");
      const id = await placeWidget(s.mine, s.board, { type: "widget", id: await pooled() });
      expect((await row(id)).settings.analysis).toEqual(recipe);
    }
    const ids = [s.metric.id];
    for (let i = 0; i < 12; i++) {
      const m = await s.src.metric(s.owner, { name: `Extra ${i}` });
      await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.target, metric_id: m.id, created_by: s.owner }));
      ids.push(m.id);
    }
    await expect(saveToPool(s.mine, spec({ entry: "matrix", slots: { metrics: ids }, settings: {} }), "Too many")).rejects.toBeInstanceOf(Refused);
    // Control: twelve are fine.
    await saveToPool(s.mine, spec({ entry: "matrix", slots: { metrics: ids.slice(0, 12) }, settings: {} }), "Twelve");
  });
});

describe("the title of a pinned analysis, strictly", () => {
  it("is the generic question for any text over an offered input (accents, other forms, parts of words, spaces), and kept over own inputs only", async () => {
    const s = await live();
    const generic = (await row(await placeWidget(s.mine, s.board, { ...spec(mixed(s)), title: SECRET_NAME } as never))).title;
    for (const typed of ["Zébra pipeline", "Zebra\u00a0pipeline", "ZEBRA   PIPELINE", "Z e b r a", "Alder Revenue", "Source", "dept sales", "Pipeline", "Zeb"]) {
      const w = await row(await placeWidget(s.mine, s.board, { ...spec(mixed(s)), title: typed } as never));
      expect(w.title).toBe(generic);
    }
    const nfd = await row(await placeWidget(s.mine, s.board, { ...spec(mixed(s)), title: "Zebra pipeline".normalize("NFD") } as never));
    expect(nfd.title).toBe(generic);
    const own = await row(await placeWidget(s.mine, s.board, { ...spec({ entry: "usual", slots: { metric: [s.own.id] }, settings: {} }), title: "Zebra pipeline check" } as never));
    expect(own.title).toBe("Zebra pipeline check");
  });
});

describe("the settings of a pinned analysis", () => {
  it("keep the recipe and the display flags only: text a browser adds is dropped on placing, saving and changing", async () => {
    const s = await live();
    const crafted = { analysis: mixed(s), window: 6, headline: "H", footnote: "F", kicker: "K", subline: "S", source: "Zebra", note: "N", panels: [{}], callouts: [{}], highlight: "x", period: "p" };
    const check = (w: Widget) => {
      expect(Object.keys(w.settings).sort()).toEqual(["analysis", "window"]);
      expect(JSON.stringify(w.settings)).not.toContain("Zebra");
    };
    const id = await placeWidget(s.mine, s.board, { type: "spec", template: "analysis", metricIds: [], settings: crafted as never });
    check(await row(id));
    await updateWidget(s.mine, id, { settings: { ...crafted, headline: "Again" } as never });
    check(await row(id));
    await saveToPool(s.mine, { type: "spec", template: "analysis", metricIds: [], settings: crafted as never }, "Pooled");
    check(await row(await pooled()));
  });
});

describe("who reads a pinned analysis", () => {
  it("is never an Access Key: it places none, and reads none of an offered input, nor its name, through the dashboard calls", async () => {
    const s = await live();
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    await placeWidget(s.mine, s.board, { ...spec(mixed(s)), title: SECRET_NAME } as never);
    const secret = (await createAccessKey(s.mine, { name: "K", scopes: ["metrics:read", "dashboards:read", "dashboards:write"], expiresOn: day })).secret;
    const key = (await actorForSecret(secret)) as KeyActor;
    await expect(addWidgetWithKey(key, s.board, { view: "analysis", metrics: [], title: "x" } as never)).rejects.toThrow();
    const seen = JSON.stringify([await getDashboardWithKey(key, s.board), await listDashboardsWithKey(key)]);
    expect(seen).not.toContain(SECRET_NAME);
    expect(seen).not.toContain("Source dept");
    expect(seen).not.toContain(`"id":${s.metric.id},`);
    expect(seen).not.toContain("takeaway");
  });

  it("is a Stand-in by its own membership only: a member's reading for a member, nothing for one who is a Guest", async () => {
    const s = await live();
    const w = await row(await placeWidget(s.mine, s.board, spec(mixed(s))));
    const ids = widgetMetricIds(w.metric_ids, w.settings);
    const standIn = await s.person("member");
    const outsider = await s.person("guest");
    for (const id of [standIn, outsider]) {
      const own = (await must(db().from("metrics").insert({ slug: `m-${id.slice(2, 10)}`, name: "Own", owner_id: s.member, workspace_id: s.target, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["web_form"] }).select("id").single()))! as { id: number };
      await must(db().from("tokens").insert({ code: `tk-test-${id}`, metric_id: own.id, submitter_id: s.member, stand_in_id: id }));
    }
    expect(JSON.stringify(await offeredTiles(s.actor(standIn), ids, "member"))).toBe(JSON.stringify(await offeredTiles(s.mine, ids, "member")));
    expect((await offeredTiles(s.actor(outsider, "guest"), ids, "member"))![s.metric.id]).toEqual({ state: "not_available" });
    expect((await readOfferedMetrics(s.actor(outsider, "guest"), ids, "member"))[s.metric.id] ?? null).toBeNull();
  });
});
