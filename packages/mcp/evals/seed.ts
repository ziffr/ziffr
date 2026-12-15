// What a scenario's Workspace holds before the person speaks (ticket #1466; GLOSSARY: Metric, Submitter, Observation,
// Dashboard, Thread, Task): a small shop with two weekly Metrics and a monthly one, their values and a dashboard,
// made through the core and the database test fixtures. Everyone in it is made up and has no address, so nothing is sent.
import { createDashboard, placeWidget } from "@ziffr/core/dashboards";
import { periodStart, shiftPeriod } from "@ziffr/core/periods";
import { ask, reply } from "@ziffr/core/questions";
import type { workspace } from "@ziffr/core/test/db-fixtures";

/** The Workspace a seed fills; `teammateIds` follow the scenario's `teammates` (here: Anna, then Chris). */
type SeedContext = { w: Awaited<ReturnType<typeof workspace>>; personId: string; teammateIds: string[]; language: "de" | "en" };
/** Fills a scenario's Workspace. */
export type Seed = (c: SeedContext) => Promise<void>;

/** The shop's words in both languages; the checks look for them too. */
export const SHOP = {
  en: { orders: "Orders", visitors: "Shop visitors", revenue: "Revenue", dashboard: "Shop", asked: "Why so few orders?", reason: "The card reader was broken for four days.", task: "Please check the revenue figure." },
  de: { orders: "Bestellungen", visitors: "Ladenbesucher", revenue: "Umsatz", dashboard: "Laden", asked: "Warum so wenige Bestellungen?", reason: "Der Kartenleser war vier Tage kaputt.", task: "Bitte prüf den Umsatz." },
} as const;

/** The first day of the week before this one, by the machine's clock (a run over Monday midnight may miss it). */
export const lastWeek = () => shiftPeriod(periodStart(new Date(), "week", 1), "week", -1);

// Oldest first, ending with the week before last.
const ORDERS = [112, 118, 121, 124];
const VISITORS = [430, 455, 447, 468];
// The last three full months, oldest first.
const REVENUE = [38200, 40100, 41800];

/** The shop. With `reported`, last week has its values too: Orders fell to 12, and Anna says why in a Thread (`reason`
 * replaces her words). Without, last week is still to be submitted for both weekly Metrics, so "last week" alone does
 * not say which one is meant. */
export const shop = ({ reported, reason }: { reported: boolean; reason?: string }): Seed => async ({ w, personId, teammateIds, language }) => {
  const names = SHOP[language];
  const actor = w.actor(personId, "owner");
  const [anna] = teammateIds;
  const orders = await w.metric(personId, { name: names.orders, period: "week" });
  const visitors = await w.metric(personId, { name: names.visitors, period: "week" });
  const revenue = await w.metric(personId, { name: names.revenue, period: "month", unit: "EUR" });
  const week = lastWeek();
  for (const [metric, values, latest] of [[orders, ORDERS, 12], [visitors, VISITORS, 472]] as const) {
    await w.token(metric.id, personId);
    for (const [i, v] of values.entries()) await w.value(metric.id, shiftPeriod(week, "week", i - values.length), v, personId);
    if (reported) await w.value(metric.id, week, latest, personId);
  }
  const month = periodStart(new Date(), "month", 1);
  for (const [i, v] of REVENUE.entries()) await w.value(revenue.id, shiftPeriod(month, "month", i - REVENUE.length), v, personId);
  const dashboardId = await createDashboard(actor, names.dashboard);
  for (const metric of [orders, visitors, revenue]) await placeWidget(actor, dashboardId, { type: "metric", id: metric.id });
  // A Task waiting for the person.
  await w.share(revenue.id, anna);
  // Due today, so it belongs to this week on whichever day the evals run (a later day can fall into the next week).
  const due = periodStart(new Date(), "day", 1);
  await ask(w.actor(anna, "member"), { metricId: revenue.id, period: shiftPeriod(month, "month", -1), assigneeId: personId, kind: "task", text: names.task, due });
  if (reported) {
    await w.share(orders.id, anna);
    const question = await ask(actor, { metricId: orders.id, period: week, assigneeId: anna, text: names.asked });
    await reply(w.actor(anna, "member"), question, reason ?? names.reason, null);
  }
};
