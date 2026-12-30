// Setting a Starter Kit's Goals up on a plan without them (GLOSSARY: Goals, Rating, Starter Kit; specs 0122, 0140). Ratings
// are paid (`goals_ratings`), and a kit is never refused for them: they are taken out of what there is to set up, with
// their Goal tiles and Goals widgets, and said by name. createMetric still holds the plan itself for every way in.
import { isGoalView } from "@ziffr/pack";
import type { InstalledForSetup, TemplateRow } from "./pack-setup-install";
import type { DashboardTemplateBody } from "./types";

/** A Dashboard Template without its Goal widgets and the Slots only they filled, or null when nothing but headings is left. */
function withoutGoalWidgets(t: TemplateRow, gone: ReadonlySet<string>): TemplateRow | null {
  const widgets = (t.body as DashboardTemplateBody).widgets ?? [];
  const slots = t.slots ?? [];
  // A heading that stood over Goal widgets only goes with them; one with anything else under it stays.
  const headsOnlyGoals = (h: (typeof widgets)[number]) => {
    const across = (w: typeof h) => w.x < h.x + h.w && h.x < w.x + w.w;
    const end = Math.min(...widgets.filter((w) => w.view === "section" && w.y > h.y && across(w)).map((w) => w.y), Infinity);
    const under = widgets.filter((w) => w.view !== "section" && w.y > h.y && w.y < end && across(w));
    return under.length > 0 && under.every((w) => isGoalView(w.view));
  };
  const kept = widgets.filter((w) => !isGoalView(w.view) && !(w.view === "section" && headsOnlyGoals(w)));
  const open = slots.map((s, i) => ({ s, i })).filter(({ s }) => !gone.has(s.suggests ?? ""));
  if (kept.length === widgets.length && open.length === slots.length) return t;
  if (!kept.some((w) => w.view !== "section")) return null;
  const at = new Map(open.map(({ i }, n) => [i, n]));
  const renumbered = kept.map((w) => ({
    ...w,
    metricSlots: w.metricSlots.flatMap((i) => at.get(i) ?? []),
    settings: w.settings.panels ? { ...w.settings, panels: w.settings.panels.map(({ slot, ...p }) => ({ ...p, ...(slot !== undefined && at.has(slot) ? { slot: at.get(slot)! } : {}) })) } : w.settings,
  }));
  return { ...t, slots: open.map(({ s }) => s), body: { ...(t.body as DashboardTemplateBody), widgets: renumbered } };
}

/** What there is to set up without the Goals, and in plain words what was left out. Unchanged when the kit has none. */
export function withoutGoals(p: InstalledForSetup): InstalledForSetup {
  const ratings = [...p.entries.values()].filter((e) => e.kind === "rating");
  if (!ratings.length) return p;
  const gone = new Set(ratings.map((e) => e.pack_key));
  const dashboards = new Map<string, TemplateRow>();
  const dropped: string[] = [];
  for (const [key, t] of p.dashboards) {
    const left = withoutGoalWidgets(t, gone);
    if (left) dashboards.set(key, left);
    else dropped.push(t.name);
  }
  const names = (list: string[]) => list.map((n) => `“${n}”`).join(", ");
  const goalsLeftOut = `Ratings and Goals are part of a paid plan, so these Goals are left out: ${names(ratings.map((e) => e.name))}, with their Goal tiles and widgets.${dropped.length ? ` So is ${dropped.length === 1 ? "the dashboard" : "the dashboards"} ${names(dropped)}, which shows nothing else.` : ""} Everything else is set up.`;
  return {
    ...p,
    goalsLeftOut,
    entries: new Map([...p.entries].filter(([k]) => !gone.has(k))),
    feeds: p.feeds.map((f) => ({ ...f, fills: f.fills.filter((k) => !gone.has(k)) })),
    dashboards,
  };
}
