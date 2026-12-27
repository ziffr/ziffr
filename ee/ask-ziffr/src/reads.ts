// The reads behind the tools of Ask Ziffr (spec 0119, "The model loop"): each calls a core function as the asker, with a key-shaped
// actor that holds only the scope `metrics:read`, so every read is checked where the MCP tools' reads are checked and nothing that
// changes data can be reached. The core's functions, not this file, decide what the asker may see; this file only cuts what they
// return: at most 40 values of a Metric, no person's name or email address, no free text of people (threads, comments, Notes, the
// words of Tasks and Questions). Visibility: a Metric the asker may not see is "not found", the same as one that does not exist.
import { Forbidden, Refused, type Actor, type KeyActor } from "@ziffr/core/actor";
import { getMetric, listMetrics, listObservations } from "@ziffr/core/api";
import { listAnalysesWithKey, listHeadsUpsWithKey, listTakeawaysWithKey, runAnalysisWithKey } from "@ziffr/core/api-analysis";
import { listWorkflowNames, periodTimeline, workflowPeriods } from "@ziffr/core/period-timeline";
import { schedule } from "@ziffr/core/schedule";
import { findMetrics } from "@ziffr/core/search";
import { periodLabel, periodStart, shiftPeriod } from "@ziffr/core/periods";
import { numberStyleOf } from "@ziffr/core/workspace-settings";
import { readHierarchiesWithKey, readItemWithKey, readMissingWithKey, type ItemTable } from "@ziffr/ee-hierarchies";
import { changeLine, highestLine, itemLine, missingLine, safeName } from "./hierarchy-lines";
import { yearStartOf } from "@ziffr/core/fiscal-year";
import { giveResult, MAX_VALUES, noteLine, noteTakeaway, OutOfTime, READ_TOOLS, type Budget, type Facts, type MetricFact, type RunTool } from "./tools";

/** The most pages of values one get_metric reads, and the time kept free at the end of the question (the cap is checked between pages and between tools). */
const MAX_PAGES = 20;
const TIME_KEPT_MS = 1_000;

const NOT_FOUND = { error: "That Metric was not found." };
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The most items one Hierarchy read names, and the most characters its rows may take (a tool result is cut at 6,000). */
const MAX_ITEMS = 40;
const MAX_ROWS = 15;
const ROWS_MAX_CHARS = 4_500;
/** The most missing cells one read names. */
const MAX_MISSING = 15;
/** Said with a "not found", to a person who has a Hierarchy: the question may be about one of its items. */
const HIERARCHY_HINT = "If the question is about a region, team, country or another such item, use list_hierarchies, then get_hierarchy_item.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The actor the reads run as: the asker, holding the scope to read and no other, so a function that changes data refuses it. */
const readerOf = (actor: Actor): KeyActor => ({ personId: actor.personId, workspaceId: actor.workspaceId, role: actor.role, key: { id: "ask-ziffr", scopes: ["metrics:read"] } });

/** The tool runner for one asker. A refusal or a missing Metric becomes words for the model, never an error with detail. */
export function toolsAs(actor: Actor): RunTool {
  const ka = readerOf(actor);
  return async (name, input, facts, budget) => {
    if (!READ_TOOLS.has(name)) return giveResult(facts, "unknown", { error: "There is no such tool." });
    try {
      return giveResult(facts, name, await run(ka, name, input ?? {}, facts, budget));
    } catch (e) {
      if (e instanceof OutOfTime) throw e;
      // Visibility: hidden and made-up ids are marked alike. Text that is no id at all can name no item, so it is only the model's slip.
      if (name === "get_hierarchy_item" && e instanceof Forbidden) facts.unseen ||= UUID.test(String(input?.item_id ?? ""));
      else if (!(e instanceof Refused || e instanceof Forbidden)) facts.failed = true;
      // Only the words of a refusal Ziffr wrote (a plan sentence, "too few values") reach the model; anything else is a plain failure.
      if (e instanceof Forbidden && e.message === "Forbidden") return giveResult(facts, name, name === "get_metric" ? { ...NOT_FOUND, ...(await hint(ka)) } : NOT_FOUND);
      if (e instanceof Refused || e instanceof Forbidden) return giveResult(facts, name, { refused: text(e.message, 300) });
      return giveResult(facts, name, { error: "That could not be read." });
    }
  };
}

function fact(facts: Facts, m: { slug: string; name: string; period: string; unit?: string | null; unit_position?: "before" | "after" | null; decimals?: number | null }): MetricFact {
  const known = facts.metrics.get(m.slug);
  if (known) return known;
  const f: MetricFact = { slug: m.slug, name: m.name, period: m.period, unit: m.unit ?? null, unit_position: m.unit_position ?? null, decimals: m.decimals ?? null, values: new Map(), fetched: false, ranges: [] };
  facts.metrics.set(m.slug, f);
  return f;
}

/** `{ hint }` where the asker has a Hierarchy, else nothing. */
async function hint(ka: KeyActor): Promise<{ hint?: string }> {
  try { return (await readHierarchiesWithKey(ka)).length ? { hint: HIERARCHY_HINT } : {}; } catch { return {}; }
}

async function run(ka: KeyActor, name: string, input: Record<string, unknown>, facts: Facts, budget?: Budget): Promise<unknown> {
  switch (name) {
    case "list_metrics": {
      const { items, next } = await listMetrics(ka, { limit: 50 });
      for (const m of items) { fact(facts, m); facts.touched.add(m.slug); }
      return { metrics: items.map((m) => ({ slug: m.slug, name: text(m.name, 120), period: m.period, unit: m.unit })), more: next !== null, ...(items.length ? {} : await hint(ka)) };
    }
    case "get_metric": {
      const slug = text(input.slug, 120);
      const m = await getMetric(ka, slug);
      const f = fact(facts, m);
      facts.touched.add(m.slug);
      const from = typeof input.from === "string" && DAY.test(input.from) ? input.from : null;
      const to = typeof input.to === "string" && DAY.test(input.to) ? input.to : null;
      const all: { period: string; value: number; state: string }[] = [];
      let after: string | null = null;
      for (let page = 0; page < MAX_PAGES; page++) {
        // The wall time of the question is checked between pages, not only between tools.
        if (budget && budget.remainingMs() <= TIME_KEPT_MS) throw new OutOfTime();
        const r = await listObservations(ka, slug, { from, to, after, limit: 100 });
        all.push(...r.items.map((o) => ({ period: o.period, value: o.value, state: o.state })));
        if (!r.next) break;
        after = r.next;
      }
      const latest = all.slice(-MAX_VALUES);
      f.fetched = true;
      for (const v of latest) f.values.set(v.period, v.value);
      // The range actually read: what was asked for, but where only the latest 40 are kept, from the first of those on. Reads of the same Metric add up.
      const cut = all.length > latest.length;
      f.ranges.push([cut ? latest[0].period : from ?? "0000-01-01", to ?? "9999-12-31"]);
      const out = { slug: m.slug, name: text(m.name, 120), description: text(m.description, 400), period: m.period, unit: m.unit, polarity: m.polarity, target_min: m.target_min, target_max: m.target_max, values: latest, values_cut: all.length > latest.length };
      return out;
    }
    case "find": {
      const found = await findMetrics(ka, text(input.words, 100));
      for (const f of found.slice(0, 8)) facts.touched.add(f.slug);
      return { metrics: found.slice(0, 8).map((f) => ({ slug: f.slug, name: text(f.name, 120), period_label: f.period_label })), ...(found.length ? {} : await hint(ka)) };
    }
    case "period_status": {
      const all = (await listWorkflowNames(ka, { limit: 50 })).items;
      // The Metrics of a Workflow are not listed here, so a later check of what the person may still see is not possible: the turn is not remembered.
      if (all.length) facts.unknown = true;
      const want = text(input.workflow, 120).toLowerCase();
      const hit = all.filter((w) => String(w.id) === want || w.name.toLowerCase() === want);
      if (hit.length !== 1) return { workflows: all.map((w) => ({ id: w.id, name: text(w.name, 120) })), ...(await hint(ka)) };
      const period = typeof input.period === "string" && DAY.test(input.period) ? input.period : (await workflowPeriods(ka, hit[0].id, 1))[0];
      if (!period) return { error: "This Workflow has no period yet." };
      const t = await periodTimeline(ka, hit[0].id, period);
      // Counts only: the events name people and Threads, so none of them is passed on.
      return { workflow: text(t.workflow.name, 120), period: t.label, in: t.in, of: t.of, published: t.published, locked: t.locked, finished: t.finished };
    }
    case "my_schedule": {
      const s = await schedule(ka);
      // Only values asked for and Approvals, by Metric name and period: the words of a Task or Question are a colleague's free text.
      const entries0 = [...s.overdue, ...s.days.flatMap((d) => d.entries), ...s.undated].filter((e) => e.metric && (e.kind === "value_due" || e.kind === "approval"));
      const entries = entries0.slice(0, 20);
      for (const e of entries) if (e.metric) facts.touched.add(e.metric.slug);
      return { today: s.today, entries: entries.map((e) => ({ kind: e.kind, metric: text(e.metric?.name, 120), period: e.period.label, date: e.date, late: e.overdue })) };
    }
    case "list_takeaways": {
      const r = await listTakeawaysWithKey(ka, text(input.metric, 120));
      facts.touched.add(r.metric.slug);
      return { metric: { slug: r.metric.slug, name: text(r.metric.name, 120) }, takeaways: r.takeaways.slice(0, 6).map((t) => ({ ref: noteTakeaway(facts, t.takeaway), title: text(t.title, 120), sentence: text(t.takeaway.sentence ?? t.takeaway.refusal, 600) })) };
    }
    case "list_heads_ups": {
      const items = (await listHeadsUpsWithKey(ka)).slice(0, 5);
      for (const h of items) { if (!h.metrics.length) facts.unknown = true; for (const m of h.metrics) facts.touched.add(m.slug); }
      return { heads_ups: items.map((h) => ({ ref: noteTakeaway(facts, h.takeaway), metrics: h.metrics.map((m) => text(m.name, 120)), sentence: text(h.takeaway.sentence ?? h.takeaway.refusal, 600) })) };
    }
    case "list_analyses": {
      const slugs = Array.isArray(input.metrics) ? input.metrics.slice(0, 6).map((s) => text(s, 120)) : [];
      const r = await listAnalysesWithKey(ka, slugs);
      for (const sl of slugs) facts.touched.add(sl);
      return { methods: r.groups.flatMap((g) => g.methods).slice(0, 20).map((m) => ({ id: m.id, name: text(m.name, 120), sentence: text(m.sentence, 200), fits: m.fit, slots: Object.keys(m.slots ?? {}), business_plan: m.plan === "Business" })) };
    }
    case "list_hierarchies": {
      let left = MAX_ITEMS;
      let more = false;
      const hierarchies = (await readHierarchiesWithKey(ka)).slice(0, 10).map((h) => {
        const items = h.items.slice(0, left);
        left -= items.length;
        if (items.length < h.items.length) more = true;
        // Names cannot be checked again later, the Hierarchy's own included (it may have no item this month): a turn that only listed is not remembered.
        facts.listed.add(safeName(h.name));
        for (const i of items) facts.listed.add(safeName(i.name));
        return { name: safeName(h.name), items: items.map((i) => ({ item_id: i.id, name: safeName(i.name) })) };
      });
      return { how: "These are the items where the asker's view starts: anything above or beside them is not theirs to see.", hierarchies, more };
    }
    case "get_hierarchy_item":
      return hierarchyItem(ka, input, facts, budget);
    case "run_analysis": {
      const slotsIn = input.slots && typeof input.slots === "object" && !Array.isArray(input.slots) ? (input.slots as Record<string, unknown>) : {};
      const slots: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(slotsIn).slice(0, 6)) if (Array.isArray(v)) slots[text(k, 40)] = v.slice(0, 6).map((s) => text(s, 120));
      const slotted = Object.values(slots).flat();
      if (!slotted.length) facts.unknown = true;
      for (const sl of slotted) facts.touched.add(sl);
      const r = await runAnalysisWithKey(ka, { method: text(input.method, 80), slots });
      return { method: r.method, ref: noteTakeaway(facts, r.takeaway), sentence: text(r.takeaway.sentence ?? r.takeaway.refusal, 600) };
    }
  }
  return { error: "There is no such tool." };
}

/** Whether a text can be an item id at all; a made-up word such as "central-europe" is not read. */
export const isItemId = (id: unknown): boolean => UUID.test(String(id ?? ""));
/** Said to the model for an id it made up, so it does not guess again. */
const NO_SUCH_ID = { refused: "That is not an item_id, so nothing was read. Call list_hierarchies, then use the item_id it or get_hierarchy_item returned; never make one up from a name." };

/** One item with the items directly below it, the change against the period before, the highest of them and what is missing: all from reads that cut to what the asker may see. */
async function hierarchyItem(ka: KeyActor, input: Record<string, unknown>, facts: Facts, budget?: Budget): Promise<unknown> {
  // Asked before every read: the wall time of the question holds here too.
  const inTime = () => { if (budget && budget.remainingMs() <= TIME_KEPT_MS) throw new OutOfTime(); };
  if (!isItemId(input.item_id)) return NO_SUCH_ID;
  // What may be seen is decided by `readItemWithKey` alone, as for the API and MCP: an item out of sight is not found.
  const ask = { itemId: text(input.item_id, 64), numberId: text(input.number, 64) || undefined, period: text(input.period, 10) || undefined };
  inTime();
  const t = await readItemWithKey(ka, ask);
  const hierarchy = { name: safeName(t.hierarchy.name) };
  if (!t.number || !t.period) {
    facts.unknown = true;
    return { hierarchy, item: safeName(t.item.name), note: "There is no number of this Hierarchy you may see here." };
  }
  const { number, period } = t;
  facts.hierarchy = true;
  inTime();
  const style = await numberStyleOf(ka.workspaceId);
  const rows: { item_id: string; ref: string; line: string; metric: string | null; has_below: boolean }[] = [];
  const shownRows: ItemTable["below"] = [];
  let chars = 0;
  for (const row of [t.item, ...t.below]) {
    const line = itemLine(row, number, period.start, t.yearStart, style);
    chars += line.en.length + 120;
    if (rows.length >= MAX_ROWS + 1 || chars > ROWS_MAX_CHARS) break;
    rows.push({ item_id: row.itemId, ref: noteLine(facts, line.en, line.de), line: line.en, metric: row.slug, has_below: row.hasBelow });
    shownRows.push(row);
    facts.about.add(line.label.en);
    // A row without a Metric the asker may see cannot be checked again later: such a turn is not remembered.
    if (!row.slug) { facts.unknown = true; continue; }
    facts.touched.add(row.slug);
    // The figure of a row can be named by its Metric, in a marker or an item of give_answer, and is written as the row says it.
    const f = fact(facts, { slug: row.slug, name: `${safeName(row.name)}, ${safeName(number.name)}`, period: number.span, unit: number.unit, unit_position: number.unit_position, decimals: number.decimals });
    f.fetched = true;
    (f.shown ??= new Map()).set(period.start, { en: line.en, de: line.de, figure: line.figure });
  }
  const left = t.below.length + 1 - rows.length;
  const more = left > 0 ? noteLine(facts, `There are ${left} more items below ${safeName(t.item.name)} that are not shown here; open the Hierarchy in Ziffr.`, `Unter ${safeName(t.item.name)} gibt es ${left} weitere Einträge, die hier fehlen; öffnen Sie die Hierarchie in Ziffr.`) : undefined;
  const note = (line: { en: string; de: string }): string => noteLine(facts, line.en, line.de);

  const changes: { ref: string; item: string }[] = [];
  inTime();
  const before = await readItemWithKey(ka, { itemId: ask.itemId, numberId: number.id, period: period.previous }).catch(() => null);
  if (before?.number?.id === number.id && before.period) {
    const was = new Map([before.item, ...before.below].map((r) => [r.itemId, r]));
    for (const row of shownRows) {
      const line = changeLine(row, was.get(row.itemId), number, { now: period.start, before: before.period.start }, t.yearStart, style);
      if (line) changes.push({ ref: note(line), item: safeName(row.name) });
    }
  }

  const highest = left > 0 ? null : highestLine(t.item, t.below, safeName(t.item.name), number, period.start, t.yearStart, style);

  const missing: { ref: string; item: string }[] = [];
  let moreMissing: string | undefined;
  const sum = t.item.sum;
  if (t.item.hasBelow && number.addedUp && sum && sum.countIn !== null && sum.countIn < sum.countOf) {
    inTime();
    const found = await readMissingWithKey(ka, { itemId: t.item.itemId, numberId: number.id, period: period.start });
    const parent = safeName(t.item.name);
    const label = periodLabel(period.start, number.span, t.yearStart);
    for (const cell of found?.cells.slice(0, MAX_MISSING) ?? []) {
      const line = missingLine(cell, parent, safeName(number.name), label);
      missing.push({ ref: note(line), item: cell.path.map(safeName).join(" / ") });
    }
    if (found && found.cells.length > MAX_MISSING) moreMissing = noteLine(facts, `More is missing below ${parent}; open the Hierarchy in Ziffr.`, `Unter ${parent} fehlt noch mehr; öffnen Sie die Hierarchie in Ziffr.`);
  }

  const highestRef = highest ? note(highest) : null;
  facts.reads.push({
    numberId: number.id, period: period.start,
    rows: shownRows.map((r, i) => ({ itemId: r.itemId, name: safeName(r.name), ref: rows[i]!.ref, hasBelow: r.hasBelow })),
    notShown: more ?? null, changes: changes.map((c) => c.ref), highest: highestRef, missing: [...missing.map((m) => m.ref), ...(moreMissing ? [moreMissing] : [])],
  });

  return {
    how: "Ziffr wrote each `line`. Show the ones that answer with {{takeaway:REF}} or as takeaway items of give_answer; never retype their figures. The first row is the item itself, the others are directly below it. `changes` compare with the period before, `highest` names the largest directly below, `missing` says who has not delivered.",
    hierarchy, numbers: t.numbers.slice(0, 10).map((n) => ({ id: n.id, name: safeName(n.name) })), rows,
    ...(more ? { not_shown: more } : {}),
    ...(changes.length ? { changes } : {}),
    ...(highestRef ? { highest: highestRef } : {}),
    ...(missing.length ? { missing, ...(moreMissing ? { missing_more: moreMissing } : {}) } : {}),
  };
}

/** Where a day falls in a Metric's periods: the period start the figure is kept under, or null where it cannot be told. */
export async function periodOf(actor: Actor, f: MetricFact, day: string): Promise<string | null> {
  if (f.values.has(day)) return day;
  if (!DAY.test(day)) return null;
  try { return periodStart(day, f.period as never, await yearStartOf(actor.workspaceId)); } catch { return null; }
}

/** The period before one, for a "change" marker: the Metric's own previous period start, computed by Ziffr and never by the model. */
export const previousOf = async (f: MetricFact, start: string): Promise<string | null> => {
  try { return shiftPeriod(start, f.period as never, -1); } catch { return null; }
};

/** Every Metric name and Other Name the asker may see (the same visibility as list_metrics; at most 1,000 Metrics), for the typed-count check of the reply: a name that looks like a count ("3 Metrics") is not a figure. Only what the asker sees, so nothing is revealed that a tool would not. */
export async function visibleNames(actor: Actor, budget?: Budget): Promise<string[]> {
  const ka = readerOf(actor);
  const names: string[] = [];
  let after: number | null = null;
  for (let page = 0; page < 10; page++) {
    // Inside the question's wall time: where it is short, the list is empty (every typed count is then refused).
    if (budget && budget.remainingMs() <= TIME_KEPT_MS * 3) return [];
    const r = await listMetrics(ka, { after, limit: 100, includeHidden: true });
    for (const m of r.items) names.push(m.name, ...(m.other_names ?? []));
    if (r.next === null) break;
    after = r.next;
  }
  return names.filter((n) => typeof n === "string" && n);
}
