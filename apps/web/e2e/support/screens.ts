// The screens the menus walk opens (GLOSSARY: Dashboard, Widget, Deck, Snapshot): a dashboard with a chart, bars, a number and
// a gauge, a Metric with a history, a Deck and, taken through the screen, a Snapshot. Made directly in the database for
// the run's Workspace, like the other fixtures (support/world.ts): the walk tests the menus, not how a dashboard is made.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addMetric, type MetricRef, type World } from "./world";

export type MenuScreens = { orders: MetricRef; dashboardId: number; deckId: number };

async function must<T extends { error: unknown }>(p: PromiseLike<T>): Promise<T> {
  const r = await p;
  if (r.error) throw new Error(`E2E setup failed: ${JSON.stringify(r.error)}`);
  return r;
}

const SERIES = [40, 42, 45, 43, 47, 50, 52, 49, 55, 58, 54, 60];

/** Gives the run's Workspace a second Metric, a dashboard of four widgets on both Metrics and a Deck of two slides. */
export async function seedMenuScreens(db: SupabaseClient, world: World): Promise<MenuScreens> {
  const admin = world.people.admin.id;
  const w = world.workspaceId;
  const orders = await addMetric(db, w, admin, `Orders ${world.run}`, [], SERIES);
  const { data: board } = await must(db.from("dashboards").insert({ name: `Menus ${world.run}`, owner_id: admin, workspace_id: w }).select("id").single());
  const dashboardId = (board as { id: number }).id;
  const at = (template: string, metrics: number[], x: number, y: number, ww: number, h: number) => ({ owner_id: admin, dashboard_id: dashboardId, template, metric_ids: metrics, settings: {}, x, y, w: ww, h, workspace_id: w });
  await must(db.from("widgets").insert([
    at("line", [world.visits.id], 0, 0, 6, 4),
    at("bars", [orders.id], 6, 0, 6, 4),
    at("number", [world.visits.id], 0, 4, 4, 3),
    at("number", [orders.id], 4, 4, 4, 3),
    at("gauge", [orders.id], 8, 4, 4, 3),
  ]));
  const slide = (id: string, type: string, metrics: number[], options = {}) => ({ id, type, hidden: false, answers: [], metrics, options, headline: null });
  const both = [world.visits.id, orders.id];
  const document = { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide("sl_1", "cover", []), slide("sl_2", "summary", both), slide("sl_3", "chart", both, { target: true }), slide("sl_4", "table", both)] };
  const { data: deck } = await must(db.from("decks").insert({ name: `Menus deck ${world.run}`, owner_id: admin, workspace_id: w, document, made: true }).select("id").single());
  return { orders, dashboardId, deckId: (deck as { id: number }).id };
}

/** Sets how the person's screens are drawn ("light" or "dark"; the app writes it on <html data-appearance>). */
export async function setAppearance(db: SupabaseClient, personId: string, appearance: "light" | "dark") {
  await must(db.from("profiles").update({ appearance }).eq("id", personId));
}
