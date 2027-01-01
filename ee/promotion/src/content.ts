// Promotion (GLOSSARY: Promotion, Deck, Widget Template, Dashboard Template, Deck Template, Workflow Template, Theme,
// View Design, Analysis Recipe; spec 0136, ticket #3660): the rows a Promotion writes for Decks made by Ziffr,
// templates, Themes, View Designs and saved analyses. It follows what each part's own page would refuse and never widens
// who sees anything: a new part gets no Shares, a hidden slide and an offered mark stay.
import { assertCan, Refused } from "@ziffr/core/actor";
import { questionsOfDesign } from "@ziffr/core/analyses-design";
import { assertQuestionsAllowed } from "@ziffr/core/analyses-gate";
import { assertRecipesAllowed } from "@ziffr/core/analyses-save";
import { db } from "@ziffr/core/db";
import { describedDeck, describedMetricIds } from "@ziffr/core/deck-form";
import { assertDeckOfferedCap } from "@ziffr/core/offered-deck";
import { assertNoRatingOnWidget } from "@ziffr/core/rating-widget-guard";
import { reserveIds, sealedPatch, sealRow } from "@ziffr/core/sealed-columns";
import { assertOffersReachBeyond, offeredIdsOf } from "@ziffr/core/template-offered";
import { ensureBaseline } from "@ziffr/core/versions";
import { MAX_WORKSPACE_DESIGNS } from "@ziffr/core/view-designs";
import { checkViewDesignValue } from "@ziffr/core/view-design";
import { allDeckMetricIds } from "@ziffr/core/visibility";
import { MAX_WORKSPACE_THEMES } from "@ziffr/core/workspace-themes";
import type { Plan, Writing } from "./apply";
import { REF, withIds } from "./refs";
import { assertMayShow, assertRevealed, checkWidget, keepKept, openedWidget, resolver, widgetColumns, withTheme } from "./surfaces";
import { held, partKey } from "./write";

type Row = Record<string, unknown>;
type DeckDescription = NonNullable<ReturnType<typeof describedDeck>>;

const of = (plan: Plan, kind: Writing["shown"]["kind"]) => plan.writing.filter((x) => x.shown.kind === kind);

async function stored(ws: string, table: "decks" | "team_templates" | "themes" | "view_designs" | "widgets", id: number): Promise<Row> {
  return (await db().from(table as "decks").select("*").eq("workspace_id", ws).eq("id", id).single().throwOnError()).data as Row;
}

const taken = (plan: Plan, w: Writing, keys: readonly string[]): Row => Object.fromEntries(keys.filter((k) => plan.takes(w, k)).map((k) => [k, w.from.fields[k]]));

async function assertRoom(plan: Plan, table: "themes" | "view_designs", max: number, noun: string): Promise<void> {
  const fresh = of(plan, table === "themes" ? "theme" : "view_design").filter((w) => !w.onto).length;
  if (!fresh) return;
  const { count } = await db().from(table).select("id", { count: "exact", head: true }).eq("workspace_id", plan.target.workspaceId).throwOnError();
  if ((count ?? 0) + fresh > max) throw new Refused(`This Workspace keeps at most ${max} ${noun}, so nothing was promoted. Delete one first.`);
}

/** The rows of the chosen Themes and View Designs, which Dashboards and Decks point at and so go first. */
export async function lookOps(plan: Plan): Promise<void> {
  const ws = plan.target.workspaceId;
  const themes = of(plan, "theme");
  if (themes.length) assertCan(plan.target, "manage-themes");
  await assertRoom(plan, "themes", MAX_WORKSPACE_THEMES, "Themes");
  for (const w of themes) {
    const id = Number(w.id);
    const part = partKey("theme", w.from.lineage);
    const values = taken(plan, w, ["name", "tokens", "slides"]);
    if (!w.onto) {
      plan.ops.push({ part, table: "themes", op: "insert", values: { ...values, id, lineage_id: w.from.lineage, owner_id: w.owner } });
      continue;
    }
    const raw = await stored(ws, "themes", id);
    await ensureBaseline("theme", id, plan.actor.personId);
    plan.ops.push({ part, table: "themes", op: "update", key: { id }, values, expect: held(raw, Object.keys(values)) });
  }
  const designs = of(plan, "view_design");
  // As on the View Designs page: only Owners and Admins add them.
  if (designs.length && plan.target.role !== "owner" && plan.target.role !== "admin") throw new Refused("Only Owners and Admins add View Designs to the Workspace, so untick them.");
  await assertRoom(plan, "view_designs", MAX_WORKSPACE_DESIGNS, "View Designs");
  for (const w of designs) {
    const id = Number(w.id);
    const part = partKey("view_design", w.from.lineage);
    const values = taken(plan, w, ["name", "body"]);
    // As adding the file does: a design that runs analyses needs them.
    if ((values.body as { analysis?: unknown } | undefined)?.analysis) await assertRecipesAllowed(plan.target);
    // A design also asks what its marks draw (a forecast, a correlation), with or without an analysis block (view-designs.ts).
    // A body the check refuses is never read back (listViewDesigns), so it asks nothing.
    const design = values.body ? checkViewDesignValue(values.body) : null;
    if (design?.ok) await assertQuestionsAllowed(plan.target, questionsOfDesign(design.design));
    if (!w.onto) plan.ops.push({ part, table: "view_designs", op: "insert", values: { ...values, id, lineage_id: w.from.lineage, added_by: w.owner } });
    else plan.ops.push({ part, table: "view_designs", op: "update", key: { id }, values, expect: held(await stored(ws, "view_designs", id), Object.keys(values)) });
  }
}

/** The source's slides with what only this Workspace decides or typed kept: a hidden slide stays hidden, a headline and
 * the answers to a question stay, a slide only here stays (before the "about" slide, which is the last). A slide made from a Snapshot belongs to its Workspace and does not travel. */
function mergedSlides(next: DeckDescription, was: DeckDescription | undefined, name: string): DeckDescription {
  const old = new Map((was?.slides ?? []).map((s) => [s.id, s]));
  const slides = next.slides.map((s) => {
    const here = old.get(s.id);
    if (s.type === "snapshot" || here?.type === "snapshot") {
      if (here?.type === "snapshot") return here;
      throw new Refused(`${name} has a slide made from a Snapshot, which stays in its Workspace. Delete that slide there, or make the Deck here.`);
    }
    if (!here) return s;
    // Answers go by their question, in order where a question stands twice.
    const left = [...here.answers];
    const answers = s.answers.map((a) => { const i = left.findIndex((x) => x.question === a.question); return i < 0 ? a : left.splice(i, 1)[0]; });
    return { ...s, headline: here.headline, answers, ...(here.hidden ? { hidden: true } : {}) } as typeof s;
  });
  const sent = new Set(next.slides.map((s) => s.id));
  const all = [...slides, ...(was?.slides ?? []).filter((s) => !sent.has(s.id))];
  const about = all.find((s) => s.type === "about");
  const merged = { ...next, slides: [...all.filter((s) => s.type !== "about"), ...(about ? [about] : [])] };
  const checked = describedDeck(merged, true);
  if (!checked) throw new Refused(`${name} would not be a Deck Ziffr can show. It was not promoted.`);
  return checked;
}

/** The rows of the chosen Decks Ziffr made. */
export async function deckOps(plan: Plan, cells: Map<string, string>): Promise<void> {
  const ws = plan.target.workspaceId;
  for (const w of of(plan, "deck")) {
    if (!w.onto) assertCan(plan.target, "create");
    const id = Number(w.id);
    const part = partKey("deck", w.from.lineage);
    const name = w.shown.name;
    const raw = w.onto ? await stored(ws, "decks", id) : null;
    const was = raw ? describedDeck(raw.document, raw.made) : undefined;
    if (raw && !was) throw new Refused(`${name} is not a Deck Ziffr makes in this Workspace, so it stays as it is.`);
    const owner = String(raw?.owner_id ?? w.owner);
    const values = taken(plan, w, ["name", "footer", "font_set"]);
    if (plan.takes(w, "theme")) values.theme_id = w.from.fields.theme ? withTheme(plan, String(w.from.fields.theme), name) : null;
    if (plan.takes(w, "description")) {
      const next = withIds(w.from.fields.description, resolver(plan, cells, name)) as DeckDescription;
      const document = mergedSlides(next, was ?? undefined, name);
      const had = raw ? allDeckMetricIds(raw.document, raw.made) : [];
      const after = describedMetricIds(document);
      const added = after.filter((m) => !had.includes(m));
      await assertMayShow(plan, added, owner, name);
      await assertNoRatingOnWidget(ws, after, had);
      await assertDeckOfferedCap(ws, document, was ?? undefined);
      if (raw) await assertRevealed(plan, w, "deck", id, owner, added);
      values.document = document;
    }
    if (!raw) {
      plan.ops.push({ part, table: "decks", op: "insert", values: { ...values, id, lineage_id: w.from.lineage, owner_id: owner, made: true } });
    } else {
      await ensureBaseline("deck", id, plan.actor.personId);
      plan.ops.push({ part, table: "decks", op: "update", key: { id }, values, expect: held(raw, [...Object.keys(values), "owner_id"]) });
    }
  }
}

/** The settings of a Widget inside a slide layout are words, as the editor keeps them. */
function wordedSettings(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(wordedSettings);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => {
    const settings = k === "props" ? (v as Row | null)?.settings : undefined;
    if (typeof settings === "object" && settings !== null) return [k, { ...(v as Row), settings: JSON.stringify(settings) }];
    return [k, wordedSettings(v)];
  }));
}

/** The rows of the chosen templates. Only its creator changes one; an offered mark is never taken off. */
export async function templateOps(plan: Plan, cells: Map<string, string>): Promise<void> {
  const ws = plan.target.workspaceId;
  for (const w of of(plan, "template")) {
    const id = Number(w.id);
    const part = partKey("template", w.from.lineage);
    const name = w.shown.name;
    const raw = w.onto ? await stored(ws, "team_templates", id) : null;
    if (raw && raw.owner_id !== plan.actor.personId) throw new Refused(`${name}: only the template's creator changes it.`);
    if (raw && plan.takes(w, "kind") && w.from.fields.kind !== raw.kind) throw new Refused(`${name}: a template does not become another kind of template.`);
    if (!raw) assertCan(plan.target, "create");
    const owner = String(raw?.owner_id ?? w.owner);
    const resolve = resolver(plan, cells, name);
    // Every Metric the template names by reference, which the person and its owner must see.
    const named = new Set<number>();
    const tracked = (ref: string) => {
      const got = resolve(ref);
      if (ref.startsWith(`${REF}metric:`) || ref.startsWith(`${REF}cell:`)) named.add(Number(got));
      return got;
    };
    const values = taken(plan, w, ["name", "description", "kind", "view", "w", "h"]);
    const oldOffered = offeredIdsOf(raw?.body) ?? [];
    if (plan.takes(w, "body")) {
      const body = wordedSettings(withIds(w.from.fields.body ?? {}, tracked)) as Row;
      const offered = [...new Set([...oldOffered, ...(offeredIdsOf(body) ?? [])])].sort((a, b) => a - b);
      const marked = offered.length || body.offered !== undefined || (raw?.body as Row | undefined)?.offered !== undefined;
      const added = offered.filter((o) => !oldOffered.includes(o));
      if (added.length) await assertOffersReachBeyond(plan.target, added);
      values.body = marked ? { ...body, offered } : body;
    }
    if (plan.takes(w, "slots")) {
      // The example Metrics of a slot are of this Workspace and stay.
      const mine = (raw?.slots ?? []) as Row[];
      values.slots = (withIds(w.from.fields.slots ?? [], tracked) as Row[]).map((slot, i) => (mine[i]?.exampleIds && mine[i].label === slot.label ? { ...slot, exampleIds: mine[i].exampleIds } : slot));
    }
    const had = new Set<number>();
    JSON.stringify(raw?.body ?? {}, (k, v) => { if ((k === "metricIds" || k === "metric_ids" || k === "metrics" || k === "sectionMetrics") && Array.isArray(v)) for (const m of v) had.add(Number(m)); return v; });
    await assertMayShow(plan, [...named].filter((m) => !had.has(m)), owner, name);
    if (!raw) plan.ops.push({ part, table: "team_templates", op: "insert", values: { ...values, id, lineage_id: w.from.lineage, owner_id: owner } });
    else {
      await ensureBaseline("template", id, plan.actor.personId);
      plan.ops.push({ part, table: "team_templates", op: "update", key: { id }, values: { ...values, updated_at: new Date().toISOString() }, expect: held(raw, [...Object.keys(values), "owner_id"]) });
    }
  }
}

/** The rows of the chosen saved analyses: a saved Widget on no Dashboard, its owner's alone. */
export async function analysisOps(plan: Plan, cells: Map<string, string>): Promise<void> {
  const ws = plan.target.workspaceId;
  const list = of(plan, "analysis");
  for (const w of list) {
    const id = Number(w.id);
    const part = partKey("analysis", w.from.lineage);
    const name = w.shown.name;
    const raw = w.onto ? await stored(ws, "widgets", id) : null;
    if (raw && (raw.owner_id !== plan.actor.personId || raw.dashboard_id !== null)) throw new Refused(`${name}: only the owner of a saved analysis changes it.`);
    const owner = String(raw?.owner_id ?? w.owner);
    const fields = Object.fromEntries(Object.entries(w.from.fields).filter(([k]) => plan.takes(w, k)));
    const columns = widgetColumns(plan, fields, resolver(plan, cells, name));
    const was = raw ? await openedWidget(ws, raw as never) : undefined;
    if (was && "settings" in columns) columns.settings = keepKept(columns.settings, was.settings);
    await checkWidget(plan, { metric_ids: [], settings: {}, ...was, ...columns }, was, owner, name);
    if (!raw) {
      const row = await sealRow("widgets", ws, { ...columns, id });
      plan.ops.push({ part, table: "widgets", op: "insert", values: { ...row, id, lineage_id: w.from.lineage, owner_id: owner, saved: true, dashboard_id: null } });
    } else {
      const patch = await sealedPatch("widgets", ws, id, columns);
      plan.ops.push({ part, table: "widgets", op: "update", key: { id }, values: patch, expect: held(raw, [...Object.keys(patch), "dashboard_id", "owner_id"]) });
    }
  }
}

/** Ids for the new parts of these kinds, by the reserving function of their table. */
export async function reserveContentIds(kind: "deck" | "template" | "theme" | "view_design" | "analysis", count: number): Promise<number[]> {
  if (!count) return [];
  if (kind === "analysis") return reserveIds("widgets", count);
  const table = { deck: "decks", template: "team_templates", theme: "themes", view_design: "view_designs" }[kind];
  return ((await db().rpc("promotion_reserve_ids", { p_table: table, p_count: count }).throwOnError()).data ?? []) as number[];
}
