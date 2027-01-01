// Promotion (GLOSSARY: Promotion, Dashboard, Widget; spec 0136, ticket #3660): the rows a Promotion writes for
// Dashboards and their Widgets. It follows what their own pages would refuse, and never widens who sees anything: new
// parts get no Shares and no View Links.
import { isRecipeOf, questionsOfWidget } from "@ziffr/core/analyses-design";
import { assertQuestionsAllowed } from "@ziffr/core/analyses-gate";
import { Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { assertPinAllowed } from "@ziffr/core/analyses-save";
import { db } from "@ziffr/core/db";
import { assertSharedMayShow } from "@ziffr/core/derived-offered";
import { funnelListProblem } from "@ziffr/core/funnel-figures";
import { ConfirmNeeded } from "./confirm";
import { assertRevealConfirmed, RevealNeedsConfirm } from "@ziffr/core/reveal-consent";
import { assertNoRatingOnWidget } from "@ziffr/core/rating-widget-guard";
import { openRows, reserveIds, sealedPatch, sealRow } from "@ziffr/core/sealed-columns";
import { assertSeesMetrics } from "@ziffr/core/sharing";
import { getGroups, getRawShares } from "@ziffr/core/access";
import { notOwn } from "@ziffr/core/offered-dashboards";
import { expandGroupShares } from "@ziffr/core/visibility";
import { ensureBaseline } from "@ziffr/core/versions";
import { readRecipe } from "@ziffr/core/pinned-analysis";
import { allowedDesign } from "@ziffr/core/view-designs";
import { allRows } from "@ziffr/core/workspace-data";
import type { Plan, Writing } from "./apply";
import { widgetIds } from "./definitions";
import { canonical, REF, withIds } from "./refs";
import { held, partKey } from "./write";

type Row = Record<string, unknown> & { id: number; lineage_id: string };

/** The target ids of the Hierarchy cells a formula, a Total or a Widget may read. */
export async function cellIds(ws: string): Promise<Map<string, string>> {
  const rows = (table: "metrics" | "hierarchy_items" | "hierarchy_numbers", columns: string) =>
    allRows<Record<string, unknown>>((from, to) => {
      const q = db().from(table).select(columns).eq("workspace_id", ws);
      return (table === "metrics" ? q.eq("hierarchy_cell", true) : q).order("id").range(from, to).throwOnError() as unknown as PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }>;
    });
  const [cells, items, numbers] = await Promise.all([rows("metrics", "id, hierarchy_item_id, hierarchy_number_id"), rows("hierarchy_items", "id, lineage_id"), rows("hierarchy_numbers", "id, lineage_id")]);
  const item = new Map(items.map((i) => [String(i.id), i.lineage_id]));
  const number = new Map(numbers.map((n) => [String(n.id), n.lineage_id]));
  return new Map(cells.map((m) => [`${REF}cell:${item.get(String(m.hierarchy_item_id))}:${number.get(String(m.hierarchy_number_id))}`, String(m.id)]));
}

/** A source value with every reference turned into the target's id. */
export function resolver(plan: Plan, cells: Map<string, string>, name: string) {
  return (ref: string): unknown => {
    if (ref.startsWith(`${REF}offered:`)) {
      return Number(ref.slice(REF.length + "offered:".length));
    }
    // A View Design removed from the source leaves the Widget its own copy, which names no design here.
    if (ref === `${REF}removed`) return 0;
    const found = plan.idOf(ref) ?? cells.get(ref);
    if (!found) throw new Refused(`${name} reads something that is not in this Workspace. Tick it too.`);
    return ref.startsWith(`${REF}tag:`) ? found : Number(found);
  };
}

/** Kept results are no part of a definition: they stay on a widget whose definition around them did not change. */
export function keepKept(next: unknown, was: unknown): unknown {
  if (typeof next !== "object" || next === null || Array.isArray(next) || typeof was !== "object" || was === null) return next;
  const old = was as Record<string, unknown>;
  const bare = Object.fromEntries(Object.entries(old).filter(([k]) => k !== "kept" && k !== "latest"));
  const out = Object.fromEntries(Object.entries(next).map(([k, v]) => [k, keepKept(v, old[k])]));
  if (canonical(out) === canonical(bare)) return old;
  return out;
}

/** Refuses a Metric of this Workspace that one of these people does not see. Only an id that is none of its own (an
 * Offered Metric) is left to the Offer, however the source wrote the reference. */
export async function assertSee(target: Actor, people: readonly string[], ids: number[]): Promise<void> {
  const offered = new Set(await notOwn(target.workspaceId, ids));
  const own = ids.filter((id) => !offered.has(id));
  for (const personId of new Set(people)) await assertSeesMetrics({ ...target, personId }, own);
}

/** Holds Metrics newly shown to what the person, and the owner of what shows them, see. */
export async function assertMayShow(plan: Plan, ids: number[], owner: string, name: string): Promise<void> {
  const planned = new Map(plan.writing.filter((w) => w.shown.kind === "metric" && !w.onto).map((w) => [Number(w.id), w.owner]));
  if (ids.some((id) => planned.has(id) && planned.get(id) !== owner)) throw new Refused(`${name}: a new Metric on it needs the same owner.`);
  try {
    await assertSee(plan.target, [plan.target.personId, owner], ids.filter((id) => !planned.has(id)));
  } catch (e) {
    if (e instanceof Forbidden) throw new Refused(`${name} would show a Metric that you or its owner do not see.`);
    throw e;
  }
}

/** Whether anyone but the actor and `metricOwner` sees this Dashboard or Deck, by owning it or a Share. */
async function othersSee(target: Actor, type: "dashboard" | "deck", id: number, owner: string, metricOwner: string): Promise<boolean> {
  const ws = target.workspaceId;
  const [raw, groups] = await Promise.all([getRawShares(ws), getGroups(ws)]);
  const audience = new Set([owner, ...expandGroupShares(ws, raw, groups).flatMap((s) => (s.object_type === type && s.object_id === id && s.user_id ? [s.user_id] : []))]);
  audience.delete(target.personId);
  audience.delete(metricOwner);
  return audience.size > 0;
}

const DASHBOARD_FIELDS = ["name", "kind", "intro", "font_set", "snapshot_every", "snapshot_wait_days"];
/** The fields of a Widget that are written as they are. */
const WIDGET_FIELDS = ["title", "template", "saved", "x", "y", "w", "h"];

/** The definition of one Widget as columns. */
export function widgetColumns(plan: Plan, fields: Record<string, unknown>, resolve: (ref: string) => unknown): Record<string, unknown> {
  const values: Record<string, unknown> = Object.fromEntries(WIDGET_FIELDS.filter((k) => k in fields).map((k) => [k, fields[k]]));
  if ("metrics" in fields) values.metric_ids = withIds(fields.metrics, resolve);
  if ("settings" in fields) values.settings = withIds(fields.settings, resolve);
  return values;
}

/** Refuses what placing or editing this Widget would refuse. Returns the Metrics it newly draws. */
export async function checkWidget(plan: Plan, next: Record<string, unknown>, was: Record<string, unknown> | undefined, owner: string, name: string): Promise<number[]> {
  const ws = plan.target.workspaceId;
  const template = String(next.template);
  // As on the Dashboard's page: a Free Layout cannot be drawn any more.
  if (template === "canvas") throw new Refused(`${name} has a Free Layout Widget, which cannot be drawn any more.`);
  const before = new Set(was ? widgetIds(was) : []);
  const added = [...new Set(widgetIds(next))].filter((id) => !before.has(id));
  await assertMayShow(plan, added, owner, name);
  await assertNoRatingOnWidget(ws, widgetIds(next), [...before], template);
  if (template === "funnel") {
    const problem = funnelListProblem((next.metric_ids as number[] | null) ?? []);
    if (problem) throw new Refused(`${name}: ${problem}`);
  }
  const settings = (next.settings ?? {}) as { analysis?: unknown; design?: { id?: number | null } | null };
  // Only a View Design this Workspace holds, or the copy the Widget already had; one promoted with it is the same file.
  const coming = settings.design && plan.writing.some((w) => w.shown.kind === "view_design" && Number(w.id) === settings.design!.id);
  if (settings.design && !coming) {
    settings.design = await allowedDesign(plan.target, settings.design as never, (was?.settings as { design?: never } | undefined)?.design);
  }
  // A Widget that asks a question it did not ask before (its view, its design or "Show forecast") needs the plan, as on the page (spec 0116).
  const asked = was ? questionsOfWidget(String(was.template), was.settings as never) : [];
  await assertQuestionsAllowed(plan.target, questionsOfWidget(template, settings as never).filter((q) => !asked.includes(q)));
  const had = was?.template === "analysis" ? readRecipe((was.settings as { analysis?: never } | undefined)?.analysis as never) : null;
  if (template === "analysis" && (added.length || canonical(readRecipe(settings.analysis as never)) !== canonical(had))) {
    const recipe = readRecipe(settings.analysis as never);
    if (!recipe) throw new Refused(`${name} is a pinned analysis that cannot be read.`);
    // A Metric this Promotion makes is not there yet for the gate to judge; the question and the others are.
    const fresh = new Set(plan.writing.filter((w) => w.shown.kind === "metric" && !w.onto).map((w) => Number(w.id)));
    const slots = Object.fromEntries(Object.entries(recipe.slots).map(([k, ids]) => [k, (ids as number[]).filter((id) => !fresh.has(id))]));
    await assertPinAllowed(plan.target, { ...recipe, slots } as typeof recipe);
  }
  return added;
}

/** Whoever sees an existing Dashboard or Deck sees what is added to it: that is confirmed, as on its page. */
export async function assertRevealed(plan: Plan, w: Writing, type: "dashboard" | "deck", id: number, owner: string, added: number[]): Promise<void> {
  if (!added.length) return;
  // A tick lifts these: the refusal says which part asks, by its id in the source.
  const ask = (message: string) => new ConfirmNeeded(message, "reveal", { kind: w.shown.kind, id: w.shown.sourceId });
  // A Metric this Promotion makes is not there yet for the gate to judge: nobody but its owner sees it.
  for (const m of plan.writing.filter((x) => x.shown.kind === "metric" && !x.onto && added.includes(Number(x.id)))) {
    if (!plan.confirmedReveal.has(w.ref) && await othersSee(plan.target, type, id, owner, m.owner)) throw ask(`${w.shown.name}: more people would see Metrics it gains. Confirm that for it.`);
  }
  try {
    await assertRevealConfirmed(plan.target, { type, id }, added, plan.confirmedReveal.has(w.ref) || undefined);
  } catch (e) {
    if (e instanceof RevealNeedsConfirm) throw ask(`${w.shown.name}: ${e.people.length} more ${e.people.length === 1 ? "person" : "people"} would see Metrics it gains. Confirm that for it.`);
    throw e;
  }
  await assertSharedMayShow(plan.target.workspaceId, { type, id }, added);
}

/** The rows of the chosen Dashboards and their Widgets. A Widget only the target has stays. */
export async function dashboardOps(plan: Plan, cells: Map<string, string>): Promise<void> {
  const ws = plan.target.workspaceId;
  const list = plan.writing.filter((x) => x.shown.kind === "dashboard");
  if (!list.length) return;
  const widgetsNeeded = list.reduce((n, w) => n + new Set(Object.keys(w.from.fields).filter((k) => k.includes("/")).map((k) => k.split("/")[0])).size, 0);
  const widgetIdsFree: number[] = [];
  for (let left = widgetsNeeded; left > 0; left -= 1000) widgetIdsFree.push(...await reserveIds("widgets", Math.min(left, 1000)));
  for (const w of list) {
    const id = Number(w.id);
    const part = partKey("dashboard", w.from.lineage);
    const name = w.shown.name;
    const resolve = resolver(plan, cells, name);
    const raw = w.onto ? (await db().from("dashboards").select("*").eq("workspace_id", ws).eq("id", id).single().throwOnError()).data! : null;
    const tiles = w.onto ? await allRows<Row>((from, to) => db().from("widgets").select("*").eq("workspace_id", ws).eq("dashboard_id", id).order("id").range(from, to).throwOnError() as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>) : [];
    const owner = String(raw?.owner_id ?? w.owner);
    const values: Record<string, unknown> = Object.fromEntries(DASHBOARD_FIELDS.filter((k) => plan.takes(w, k)).map((k) => [k, w.from.fields[k]]));
    if (plan.takes(w, "theme")) values.theme_id = w.from.fields.theme ? withTheme(plan, String(w.from.fields.theme), name) : null;
    if (values.intro === null) values.intro = "";
    if (!raw) {
      // A Snapshot schedule is set by the Dashboard's owner alone, as on its page.
      if (values.snapshot_every && owner !== plan.actor.personId) {
        values.snapshot_every = null;
        plan.todo.push(`${name}: its owner sets the Snapshot schedule.`);
      }
      const row = await sealRow("dashboards", ws, { ...values, id });
      plan.ops.push({ part, table: "dashboards", op: "insert", values: { ...row, id, lineage_id: w.from.lineage, owner_id: owner } });
    } else {
      await ensureBaseline("dashboard", id, plan.actor.personId);
      // As on the Dashboard's page: the Snapshot schedule is its owner's.
      if (("snapshot_every" in values || "snapshot_wait_days" in values) && raw.owner_id !== plan.actor.personId) throw new Refused(`${name}: only the Dashboard's owner changes its Snapshot schedule.`);
      const patch = Object.keys(values).length ? await sealedPatch("dashboards", ws, id, values) : null;
      if (patch) plan.ops.push({ part, table: "dashboards", op: "update", key: { id }, values: patch, expect: held(raw, [...Object.keys(patch), "owner_id"]) });
      else plan.ops.push({ part, table: "dashboards", op: "check", key: { id }, expect: held(raw, ["owner_id"]) });
    }

    const added: number[] = [];
    const lineages = new Set(Object.keys(w.from.fields).filter((k) => k.includes("/")).map((k) => k.split("/")[0]));
    for (const lineage of lineages) {
      const old = tiles.find((t) => t.lineage_id === lineage);
      const prefix = `${lineage}/`;
      // A new Widget takes its whole definition; an existing one the fields taken.
      if (!old && raw && ![...w.take].some((k) => k.startsWith(prefix))) continue;
      const fields = Object.fromEntries(Object.entries(w.from.fields).filter(([k]) => k.startsWith(prefix) && (!old || w.take.has(k))).map(([k, v]) => [k.slice(prefix.length), v]));
      if (!Object.keys(fields).length) continue;
      const columns = widgetColumns(plan, fields, resolve);
      const widgetId = old ? old.id : widgetIdsFree.shift()!;
      const was = old ? (await openedWidget(ws, old)) : undefined;
      if (was && "settings" in columns) columns.settings = keepKept(columns.settings, was.settings);
      const next: Record<string, unknown> = { metric_ids: [], settings: {}, ...was, ...columns };
      // Metrics and settings are taken separately, and a recipe's Slots are drawn Metrics (they give sight, widget-metrics.ts).
      // Outside a pinned analysis a recipe that no longer names the Widget's own Metrics is taken out.
      const settled = next.settings as { analysis?: unknown } | null;
      if (next.template !== "analysis" && settled?.analysis !== undefined && !isRecipeOf(readRecipe(settled.analysis), String(next.template), (next.metric_ids as number[] | null) ?? [])) {
        const { analysis: _stale, ...rest } = settled;
        columns.settings = next.settings = rest;
      }
      added.push(...await checkWidget(plan, next, was, owner, name));
      if (!old) {
        const row = await sealRow("widgets", ws, { ...columns, id: widgetId });
        plan.ops.push({ part, table: "widgets", op: "insert", values: { ...row, id: widgetId, lineage_id: lineage, owner_id: owner, dashboard_id: id } });
      } else {
        const patch = await sealedPatch("widgets", ws, widgetId, columns);
        plan.ops.push({ part, table: "widgets", op: "update", key: { id: widgetId }, values: patch, expect: held(old, [...Object.keys(patch), "dashboard_id", "owner_id"]) });
      }
    }
    if (raw) await assertRevealed(plan, w, "dashboard", id, owner, [...new Set(added)]);
  }
}

/** The target id of the Theme a Dashboard or Deck names. */
export function withTheme(plan: Plan, ref: string, name: string): number {
  const id = plan.idOf(ref);
  if (!id) throw new Refused(`${name} uses a Theme that is not in this Workspace. Tick it too.`);
  return Number(id);
}

/** A stored Widget row with its sealed title opened. */
export async function openedWidget(ws: string, row: Row): Promise<Record<string, unknown>> {
  return (await openRows("widgets", ws, [{ ...row }]))[0] as unknown as Record<string, unknown>;
}


