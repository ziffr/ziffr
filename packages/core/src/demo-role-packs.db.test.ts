// The demo's roles and their Packs (#2162): what a reset seeds, who sees it, and that a second reset makes it again.
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { resetDemoWorkspace } from "./demo-reset";
import { DEMO_ROLES, seedDemoRolePacks } from "./demo-role-packs";
import { getMetrics } from "./workspace-data";
import { visibleMetricIds } from "./access";
import { targetFor } from "./compare";
import { JANUARY } from "./periods";
import { completePeriods } from "./snapshot-periods";
import { workspaceToday } from "./workspace-clock";
import { DEMO_WORKSPACE_ID as demo } from "./team";

const rows = async (table: string, columns: string) => ((await db().from(table).select(columns).eq("workspace_id", demo).throwOnError()).data ?? []) as unknown as Record<string, unknown>[];

describe("the demo's roles", () => {
  beforeAll(async () => {
    await db().rpc("demo_reset", { min_gap: "0 seconds" }).throwOnError();
    await db().rpc("prototype_seed_history").throwOnError();
    await seedDemoRolePacks();
    // Again, as the next night: nothing of the last one may stand in the way.
    await db().rpc("demo_reset", { min_gap: "0 seconds" }).throwOnError();
    await resetDemoWorkspace();
    await db().rpc("demo_reset", { min_gap: "0 seconds" }).throwOnError();
    await db().rpc("prototype_seed_history").throwOnError();
    await db().rpc("prototype_seed_metric_words").throwOnError();
    await seedDemoRolePacks();
  }, 600_000);

  it("installs each Pack once and has no Metric twice", async () => {
    expect((await rows("pack_installs", "pack_id")).map((r) => r.pack_id).sort()).toEqual(DEMO_ROLES.map((r) => r.pack).sort());
    const metrics = await getMetrics(demo);
    const names = metrics.map((m) => `${m.name}|${m.period}`);
    expect(names.length).toBe(new Set(names).size);
    for (const name of ["Revenue", "Headcount", "Cash balance"]) expect(metrics.filter((m) => m.name === name)).toHaveLength(1);
  });

  it("opens each person on their role's Dashboard, with every Metric on it visible to them", async () => {
    const dashboards = new Map((await rows("dashboards", "id, name")).map((d) => [d.id, d.name]));
    const homes = Object.fromEntries((await rows("memberships", "user_id, home_dashboard_id")).map((m) => [m.user_id, dashboards.get(m.home_dashboard_id) ?? null]));
    expect(homes).toMatchObject({ sara: "Monthly overview", anna: "Sales monthly", mia: "Finance monthly", ben: "Operations weekly", tom: "Support weekly", lena: "Support weekly", jonas: "Support weekly", priya: "People monthly", greta: null });
    const metrics = await getMetrics(demo);
    const widgets = await rows("widgets", "dashboard_id, metric_ids");
    for (const m of await rows("memberships", "user_id, home_dashboard_id")) {
      if (!m.home_dashboard_id) continue;
      const seen = await visibleMetricIds(demo, String(m.user_id), metrics);
      const on = widgets.filter((w) => w.dashboard_id === m.home_dashboard_id).flatMap((w) => w.metric_ids as number[]);
      expect(on.length).toBeGreaterThan(0);
      expect(on.filter((id) => !seen.has(id)), String(m.user_id)).toEqual([]);
    }
  });

  it("shows every role's Dashboard and Deck to Sara, where visitors start", async () => {
    const shares = (await rows("shares", "object_type, object_id, user_id")).filter((s) => s.user_id === "sara");
    for (const [table, type] of [["dashboards", "dashboard"], ["decks", "deck"]] as const) {
      const theirs = (await rows(table, "id, owner_id")).filter((d) => d.owner_id !== "sara" && d.owner_id !== "ben");
      expect(theirs.length).toBeGreaterThan(0);
      expect(theirs.filter((d) => !shares.some((s) => s.object_type === type && s.object_id === d.id))).toEqual([]);
    }
  });

  it("shows each role's Goal with check-ins of its Scale", async () => {
    const goals = (await rows("metrics", "id, kind, scale, owner_id")).filter((m) => m.kind === "rating" && DEMO_ROLES.some((r) => r.lead === m.owner_id));
    const tiles = (await rows("widgets", "template, metric_ids")).filter((w) => w.template === "goal").flatMap((w) => w.metric_ids as number[]);
    const mine = goals.filter((g) => tiles.includes(Number(g.id)));
    expect(mine.length).toBeGreaterThanOrEqual(DEMO_ROLES.filter((r) => r.dashboard).length);
    for (const g of mine) {
      const { data } = await db().from("observations").select("value").eq("workspace_id", demo).eq("metric_id", Number(g.id)).throwOnError();
      const steps = (g.scale as { value: number | null }[]).map((s) => s.value);
      expect(data?.length, String(g.id)).toBeGreaterThan(0);
      expect(data!.filter((o) => !steps.includes(Number(o.value))), String(g.id)).toEqual([]);
    }
  });

  it("keeps the shared demo's name through a reset", async () => {
    const { data } = await db().from("workspaces").select("name").eq("id", demo).single().throwOnError();
    expect(data?.name).toBe("Northwind Goods (shared demo)");
  });

  it("gives the Guest nothing new", async () => {
    const mine = (await rows("shares", "object_type, user_id")).filter((s) => s.user_id === "greta").map((s) => s.object_type).sort();
    expect(mine).toEqual(["dashboard", "metric", "metric"]);
    const metrics = await getMetrics(demo);
    const seen = await visibleMetricIds(demo, "greta", metrics);
    expect(metrics.filter((m) => seen.has(m.id) && ["Cash balance", "Headcount", "Closed-won value"].includes(m.name))).toEqual([]);
  });

  // What each role's weekly or monthly meeting reads has to add up.
  it("tells a story that adds up", async () => {
    const metrics = await rows("metrics", "id, slug, total_targets");
    const observations = (await db().from("observations").select("metric_id, period_start, value").eq("workspace_id", demo).gte("period_start", new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10)).order("period_start").limit(5000).throwOnError()).data ?? [];
    const of = (slug: string) => new Map(observations.filter((o) => o.metric_id === metrics.find((m) => m.slug === slug)?.id).map((o) => [String(o.period_start), Number(o.value)]));
    const leads = of("new-leads");
    expect(leads.size).toBeGreaterThan(0);
    for (const [month, qualified] of of("qualified-leads")) expect(qualified, month).toBeLessThan(leads.get(month)!);
    const team = metrics.find((m) => m.slug === "team-commit")!;
    expect(team.total_targets).toBe("parts");
    expect((await rows("total_parts", "total_id")).filter((p) => p.total_id === team.id)).toHaveLength(2);
    const [opened, closed, open] = ["support-tickets-weekly", "tickets-closed", "open-tickets"].map(of);
    const weeks = [...open.keys()].slice(-4);
    for (let i = 1; i < weeks.length; i++) expect(open.get(weeks[i]), weeks[i]).toBe(open.get(weeks[i - 1])! + opened.get(weeks[i])! - closed.get(weeks[i])!);
  });

  // No weekly number is left open on purpose: the demo's open periods are monthly (Gross margin, Return rate).
  it("runs every weekly number on a Dashboard to the last complete week", async () => {
    const last = completePeriods("week", await workspaceToday(demo), 1, JANUARY)[0].start;
    const shown = new Set((await rows("widgets", "dashboard_id, metric_ids")).filter((w) => w.dashboard_id).flatMap((w) => w.metric_ids as number[]));
    // A calculated number and a Total take no values of their own; their inputs are the Pack's, seeded with the rest.
    const weekly = (await rows("metrics", "id, slug, period, formula")).filter((m) => m.period === "week" && !m.formula && shown.has(Number(m.id)));
    expect(weekly.map((m) => m.slug)).toContain("refunds-weekly");
    for (const m of weekly) {
      const { data } = await db().from("observations").select("period_start").eq("workspace_id", demo).eq("metric_id", Number(m.id)).order("period_start", { ascending: false }).limit(1).throwOnError();
      expect(data?.[0]?.period_start, String(m.slug)).toBe(last);
    }
  });

  it("writes an answer under every question of every role's Deck", async () => {
    const decks = await rows("decks", "name, document");
    for (const deck of decks) {
      const answers = (deck.document as { slides: { answers: { question: string; text: string }[] }[] }).slides.flatMap((s) => s.answers);
      expect(answers.length, String(deck.name)).toBeGreaterThan(0);
      expect(answers.filter((a) => !a.text).map((a) => a.question), String(deck.name)).toEqual([]);
    }
  });

  // A chart draws a target line only for the periods that have a target: the Board meeting's three, and the others planned.
  it("has a target for every period the charts show", async () => {
    const metrics = await getMetrics(demo);
    for (const slug of ["revenue", "cash", "runway", "won-value", "open-tickets", "first-response", "time-to-hire", "commit-north"]) {
      const m = metrics.find((x) => x.slug === slug)!;
      const shown = completePeriods(m.period as "week" | "month", await workspaceToday(demo), 13, JANUARY).map((p) => p.start);
      const { data } = await db().from("series_values").select("period_start, value").eq("workspace_id", demo).eq("metric_id", m.id).eq("kind", "target").throwOnError();
      const targets = (data ?? []).map((t) => ({ period: String(t.period_start), value: Number(t.value) }));
      expect(shown.filter((p) => targetFor(m, p, targets).value == null), slug).toEqual([]);
    }
  });

  it("makes each role's Deck in place of the plain one", async () => {
    const decks = await rows("decks", "name, owner_id, made, document");
    expect(decks).toHaveLength(DEMO_ROLES.length);
    expect(decks.some((d) => String(d.name).startsWith("Board update"))).toBe(false);
    // Every role's Deck is one Ziffr makes itself, so each shows in the demo.
    expect(decks.filter((d) => d.made).map((d) => d.owner_id).sort()).toEqual(DEMO_ROLES.map((r) => r.lead).sort());
    // Each in a Deck Design of its own (#2249), so the demo shows them.
    const designs = decks.map((d) => (d.document as { design: string }).design).sort();
    expect(designs).toEqual(DEMO_ROLES.map((r) => r.design).sort());
    expect(new Set(designs).size).toBe(DEMO_ROLES.length);
  });
});
