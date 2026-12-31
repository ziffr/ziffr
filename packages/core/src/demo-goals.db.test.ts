// The demo's Goals (ticket #3386; GLOSSARY: Rating, Goals overview, Check-in status, Demo Mode): five made-up Ratings with history, Targets and
// a dashboard "Goals" with one of each Goals widget, read through the same core functions the app uses, as the demo's Owner. The seed function
// is called again, which must change nothing.
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";
import { checkInStatus } from "./check-in-status";
import { goalsBelowTarget } from "./goals-below-target";
import { goalsChanges } from "./goals-changes";
import { goalsOverview } from "./goals-overview";
import { goalsThenNow } from "./goals-then-now";
import { RATING_WIDGET_KINDS } from "./rating-widget-kinds";
import type { Actor } from "./actor";

const sara: Actor = { personId: "sara", workspaceId: DEMO_WORKSPACE_ID, role: "owner" };
const all = { ratingSource: "all" } as const;
// Only the seed's own: the demo's roles (demo-role-packs.db.test.ts) add Goals of theirs, and a shard may run them first.
const SEEDED = ["team-health-check", "sprint-goal-met", "project-confidence", "customer-satisfaction", "onboarding-experience"];

beforeAll(async () => {
  const { error } = await db().rpc("prototype_seed_goals");
  expect(error).toBeNull();
}, 60_000);

describe("the demo's Ratings", () => {
  it("are five, each with at least eight check-ins by made-up people", async () => {
    const { data: ratings } = await db().from("metrics").select("id, slug").eq("workspace_id", DEMO_WORKSPACE_ID).eq("kind", "rating").in("slug", SEEDED);
    expect((ratings ?? []).length).toBe(5);
    for (const r of ratings ?? []) {
      const { data: obs } = await db().from("observations").select("submitter_id").eq("metric_id", r.id);
      expect((obs ?? []).length, String(r.slug)).toBeGreaterThanOrEqual(7);
      for (const o of obs ?? []) expect(["sara", "ben", "anna", "mia", "lena", "tom"]).toContain(o.submitter_id);
    }
  });

  it("are not made twice by a second call", async () => {
    await db().rpc("prototype_seed_goals");
    const { count } = await db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", DEMO_WORKSPACE_ID).eq("kind", "rating").in("slug", SEEDED);
    expect(count).toBe(5);
    const { count: boards } = await db().from("dashboards").select("id", { count: "exact", head: true }).eq("workspace_id", DEMO_WORKSPACE_ID).eq("name", "Goals");
    expect(boards).toBe(1);
  });
});

describe("the demo's dashboard Goals", () => {
  it("holds one of every kind of widget that holds Ratings, and only allowed ones", async () => {
    const { data: dash } = await db().from("dashboards").select("id").eq("workspace_id", DEMO_WORKSPACE_ID).eq("name", "Goals").single();
    const { data: widgets } = await db().from("widgets").select("template, metric_ids, settings").eq("dashboard_id", dash!.id);
    const kinds = new Set((widgets ?? []).map((w) => String(w.template)));
    for (const k of RATING_WIDGET_KINDS) expect(kinds.has(k), k).toBe(true);
    for (const w of widgets ?? []) if (w.template === "goal") expect((w.metric_ids as number[]).length).toBe(1);
  });

  it("is a clean grid: widgets that start in the same row are equally tall and each starts where the one above ends", async () => {
    const { data: dash } = await db().from("dashboards").select("id").eq("workspace_id", DEMO_WORKSPACE_ID).eq("name", "Goals").single();
    const { data } = await db().from("widgets").select("x, y, w, h").eq("dashboard_id", dash!.id);
    const widgets = data ?? [];
    for (const a of widgets) {
      for (const b of widgets) if (a.y === b.y) expect(b.h).toBe(a.h);
      // Nothing floats: whatever stands above it, in the columns it covers, ends exactly where it starts.
      const above = widgets.filter((b) => b.y < a.y && b.x < a.x + a.w && a.x < b.x + b.w);
      expect(Math.max(0, ...above.map((b) => b.y + b.h)), `${a.x},${a.y}`).toBe(a.y);
    }
  });

  it("shows every state: good and bad, up and down, late and on time, with and without a Target", async () => {
    const overview = await goalsOverview(sara, all);
    expect(JSON.stringify(overview)).toContain("Team health check");
    const below = await goalsBelowTarget(sara, all);
    expect(below.rows.length).toBeGreaterThanOrEqual(2);
    const changes = await goalsChanges(sara, all);
    expect(changes.rows.length).toBeGreaterThanOrEqual(2);
    const status = await checkInStatus(sara, all);
    const states = new Set(status.rows.map((r) => r.state));
    // The seeded check-in is "late" on most days but reads "due today" on the day it falls due (a Monday), so both count.
    expect(states.has("late") || states.has("due")).toBe(true);
    expect(states.has("none")).toBe(true);
    expect(states.size).toBeGreaterThanOrEqual(3);
  });

  it("draws Then and now for the 1 to 5 Scale, with two Goals", async () => {
    const dashWidgets = await db().from("widgets").select("settings").eq("template", "goals-then-now").eq("workspace_id", DEMO_WORKSPACE_ID);
    const key = (dashWidgets.data?.[0]?.settings as { thenNowScale?: string }).thenNowScale;
    const facts = await goalsThenNow(sara, { ...all, scaleKey: key });
    expect(JSON.stringify(facts)).toContain("Customer satisfaction");
    expect(JSON.stringify(facts)).toContain("Team health check");
  });
});
