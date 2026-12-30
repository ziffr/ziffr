// Export as Pack (spec 0030, GLOSSARY: Pack, Metric Description, Metric Catalog): a Pack made of things a person picks
// in their Workspace, to share or to publish. Every function takes the Actor first.
// Security: a Pack is shown to whoever gets the file, so it holds only Metric Descriptions of Metrics the person sees
// (never a value, an owner, a Submitter or a Token), templates, View Designs and Themes of the Workspace, and every
// text is held to the Pack's plain-text rules: what does not fit is left out, and said so, never sent as it is.
import { isGoalView, PACK_FORMAT_10, RATINGS_SINCE } from "@ziffr/pack";
import { totalParts, type PackRepeat, type PackTotal } from "@ziffr/pack";
import { PACK_HIERARCHY_LIMITS, type PackHierarchy } from "@ziffr/pack/pack-hierarchies";
import { PACK_POSITION_LIMITS } from "@ziffr/pack";
import { hierarchyKit, NO_HIERARCHIES } from "./hierarchy-kit-hook";
import { readPlaces } from "./pack-places";
import { choiceOf } from "./metric-choices";
import { ASK_NOTE_DEFAULT, isAskNote } from "./ask-note";
import { db } from "./db";
import { can, Forbidden, type Actor } from "./actor";
import { ZIFFR_VERSION } from "./ziffr-version";
import { visibleDashboards, visibleMetricIds } from "./access";
import { gatherLive, type LiveGathered } from "./pack-export-live";
import { offeredPositionNames, placePositions, whoLines, type ExportPosition, type WhoDoesWhat, type WhoPicked } from "./pack-export-who";
import { checkNames, checkWords, type NameDecisions, type NameHit } from "./pack-export-names";
import { tagSight } from "./tag-sight";
import { normaliseTagName, tagKey, tagNameProblem, TAGS_PER_ENTRY } from "./tag-names";
import { getMetrics } from "./workspace-data";
import { readParts } from "./total-parts";
import { checkPack, PACK_FORMAT, PACK_FORMAT_2, PACK_FORMAT_4, PACK_FORMAT_5, PACK_FORMAT_7, TOTAL_LISTS_SINCE, PACK_FORMAT_6, PACK_LICENSES, versionBelow, WIDGETS_SINCE, type Pack } from "./pack";
import { checkWidgetTemplateFileValue, WIDGET_TEMPLATE_FORMAT, type WidgetTemplateFile } from "./widget-template-file";
import { guideFromText, type PackGuideText } from "./pack-guide-text";
import { comesFromOf, type ComesFromChoice } from "./pack-export-numbers";
import { setUpProblems, withSetUp, type PackSetUpChoice, type PackSetUpProblem } from "./pack-export-set-up";
import { PACK_GUIDE_SECTIONS } from "@ziffr/pack/pack-guide";
import { checkSchema, type Schema } from "./json-check";
import { SAVED_WORDS, WORDS, KEY } from "./file-text";
import { checkMetricFileValue, METRIC_FILE_LIMITS, type MetricFile } from "./metric-file";
import { checkDashboardTemplateFileValue, type DashboardTemplateFile, type WidgetSettingsFile } from "./dashboard-template-file";
import { checkDeckTemplateFileValue, DECK_TEMPLATE_FORMAT, DECK_TEMPLATE_FORMAT_2, DECK_TEMPLATE_FORMAT_3, type DeckTemplateFile } from "./deck-template-file";
import { elementSlots, mapElementWords, SLIDE_ELEMENT_LIMITS } from "./slide-element";
import { slideWords } from "./file-text";
import { checkWorkflowTemplateFileValue, type WorkflowTemplateFile } from "./workflow-template-file";
import { checkThemeFileValue, holdsTheme3, plain, THEME_3_SINCE, themeToFile } from "./theme-file";
import { checkViewDesignValue, type ViewDesign } from "./view-design";
import { canonical } from "./api-submissions";
import { TEMPLATE_VIEWS } from "@ziffr/pack/kinds";
import { cleanLogo, logoProblem, PACK_LOGO_MAX_BYTES } from "@ziffr/pack/logo";
import { fontSet } from "./font-sets";
import { packSafeTemplates } from "./template-offered";
import { TAGS_SINCE, typedPackTags } from "@ziffr/pack/pack-tag";
import { checkPackLookValue, LOOKS_SINCE, MADE_FOR_SINCE, NEXT_SINCE, PACK_LOOK_LIMITS } from "@ziffr/pack";
import { MAX_APP_LOOKS } from "./app-look-choice";
import { checkDescribedDeckTemplateFileValue, DECK_TEMPLATE_FORMAT_4, DESCRIBED_DECKS_SINCE } from "@ziffr/pack/described-deck-template";
import type { PeriodChoice, DashboardTemplateBody, DeckTemplateBody, Metric, SlideShape, Slot, ThemeSlides, ThemeTokens, WidgetSettings, WorkflowTemplateBody } from "./types";
import type { FormatCheck } from "./json-check";

/** Something the person may put into a Pack, as the Export dialog lists it. */
export type ExportOption = { id: number; name: string; detail: string; /** True for a Theme whose logo may be the Pack's (spec 0039); the picture itself is fetched with `themeLogoForExport` only when picked. */ hasLogo?: boolean };
/** What the Export dialog offers, by kind. */
export type ExportOptions = Record<ExportKind, ExportOption[]> & { /** Hierarchies, listed only where the person may use them; their ids are text. */ hierarchies: { id: string; name: string; detail: string }[] };
/** A kind of thing picked by its number. */
export type ExportKind = keyof ExportKinds;
type ExportKinds = { metrics: ExportOption[]; catalog: ExportOption[]; dashboards: ExportOption[]; decks: ExportOption[]; workflows: ExportOption[]; designs: ExportOption[]; themes: ExportOption[]; /** Saved App Looks, by their number. */ looks: ExportOption[]; /** Dashboards the person may change (spec 0058). */ liveDashboards: ExportOption[]; /** Their own decks. */ liveDecks: ExportOption[]; /** The Workspace's Workflows. */ liveWorkflows: ExportOption[] };
/** What the person picked, by kind, as ids. */
export type ExportChoice = Partial<Record<ExportKind, number[]>> & { /** Hierarchies, by id. */ hierarchies?: string[] };
/** The logo the person chose for the Pack (spec 0039): the logo of one of the Workspace's Themes, or a picture they
 * uploaded as a data address. Either is checked again by the server before it goes into the file. */
export type ExportLogo = { themeId: number } | { data: string };
/** The manifest the person writes for the Pack; the `author` is the publisher the logo is shown with, and `tags` the
 * Pack Tags as typed, separated by commas. */
export type ExportManifest = { id: string; name: string; version: string; summary: string; author: string; license: string; logo?: ExportLogo; tags?: string };
/** The Pack's file and what could not go into it, with why. */
export type ExportResult = { text: string; fileName: string; leftOut: { name: string; why: string }[] };

/** How text is fitted into a file: a Pack keeps the Pack's plain-text rules; a Workspace Export (workspace-export.ts)
 * the app's own. Both say "does not fit" by an empty answer, and the caller says what was left out. */
export type TextFit = { plain: (s: unknown, max: number) => string | null; words: (s: unknown, max: number) => string | undefined; /** A paragraph of a slide's text or box that names no Slots (formats /1 and /2). */ saved: (s: unknown, max: number) => string | undefined; /** A Slide Element's words, spaces kept; empty when the file may not hold them. */ slide: (s: string) => string };

/** A Calculation Note as a Pack keeps it: on one line and whole. One the format does not take (too long, or holding such
 * a thing as a web address) is left out and said: half a definition would say something else. */
function packNote(s: unknown, name: string, leftOut: ExportResult["leftOut"]): string | undefined {
  const text = String(s ?? "").replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  const fits = [...text].length <= METRIC_FILE_LIMITS.calculationNote ? plain(text, METRIC_FILE_LIMITS.calculationNote) : null;
  if (!fits) leftOut.push({ name, why: `Only how it is calculated was left out: a Starter Kit keeps up to ${METRIC_FILE_LIMITS.calculationNote} characters of plain text, without markup or web addresses.` });
  return fits ?? undefined;
}
const fitting = (pattern: string) => (s: unknown, max: number) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  return t && !checkSchema({ type: "string", pattern } as Schema, t).length ? t : undefined;
};
const wordsOk = fitting(WORDS);
/** A Pack's text rules. */
// An element's spaces are part of its layout, so nothing is collapsed: a text is kept whole or not at all.
const slideOk = (s: string) => (checkSchema(slideWords(SLIDE_ELEMENT_LIMITS.words), s).length ? "" : s);
const PACK_FIT: TextFit = { plain, words: wordsOk, saved: fitting(SAVED_WORDS), slide: slideOk };
const slug = (name: string) => {
  const s = name.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36);
  return /^[a-z]/.test(s) ? s : `x-${s || "item"}`.slice(0, 40);
};

/** Owners and Admins may be told every name. For anyone else the keys of the file are neutral (“item-2”), never made
 * from a name and never made again because of a hidden word: either would let them learn such a word by trying. */
const seesEveryName = (actor: Actor) => actor.role === "owner" || actor.role === "admin";

// A person who may create, not a program or a Guest: they see the Workspace's templates, designs and Themes.
function assertMayExport(actor: Actor) {
  if ((actor as { key?: unknown }).key || !can(actor, "create")) throw new Forbidden();
}

// Said for a Total and never more: which Metrics are missing may be ones the person does not see.
const NOT_WHOLE = "It adds up Metrics that are not all in the Starter Kit: add them too.";

/** The target limits an entry carries: none for a Total whose targets are its parts' added up. */
function ownTargets(m: Row, total: PackTotal | undefined): { targetMin?: number; targetMax?: number } {
  if (total?.targets === "parts") return {};
  return {
    ...(m.target_min !== null && m.target_min !== undefined ? { targetMin: Number(m.target_min) } : {}),
    ...(m.target_max !== null && m.target_max !== undefined ? { targetMax: Number(m.target_max) } : {}),
  };
}

/** Where an entry's values come from: its formula, its Sources, or for a Total neither. */
function filledBy(m: Row, formula: string | undefined, total: PackTotal | undefined): Pick<MetricFile, "formula" | "sources"> {
  if (formula) return { formula };
  return total ? {} : { sources: m.sources as MetricFile["sources"] };
}

/** Takes out each Total one of whose parts was dropped on the way (its name or a field did not fit), and returns the
 * keys of the entries that stay. */
function dropPartTotals(metrics: Pack["contents"]["metrics"] & object, held: readonly (readonly [number, string])[], picked: Set<string> | Map<string, unknown>, leftOut: { name: string; why: string }[]): Set<string> {
  const present = () => new Set([...metrics.map((x) => x.key), ...[...held].map(([, key]) => key)]);
  const kept = present();
  for (let i = metrics.length - 1; i >= 0; i--) {
    const t = metrics[i]!.total;
    if (!t || !totalParts(t).some((k) => !kept.has(k))) continue;
    leftOut.push({ name: metrics[i]!.metric.name, why: NOT_WHOLE });
    picked.delete(metrics[i]!.key);
    metrics.splice(i, 1);
  }
  return present();
}

/** A Total as a kit writes it, or why it is left out. It goes in as the list of the Metrics it counts now, and only
 * whole, so a kit never holds a smaller sum; which ones are missing is never said: the person may not see them. */
export function totalEntry(m: Row, src: "metric" | "catalog", lists: Record<number, { part: number; last: string | null }[]>, slugOf: Map<number, string>, keyOfInput: Map<string, string>, overRepeat: (m: Row, of: string) => string | { key: string }): PackTotal | string {
  const stored = m.total as { of?: string; parts?: string[]; targets?: unknown };
  const targets = stored.targets === "parts" ? "parts" : "own";
  const own = src === "metric" ? (lists[Number(m.id)] ?? []).filter((p) => p.last === null).map((p) => slugOf.get(p.part)) : stored.parts;
  if (!own) {
    // A Total a kit brought that nobody has set up yet: it goes on naming the entry of its Repeat.
    const part = stored.of === undefined ? NOT_WHOLE : overRepeat(m, stored.of);
    return typeof part === "string" ? part : { of: part.key, targets };
  }
  // A part the person does not see has no slug: not whole, whatever the other entries are keyed by.
  if (!own.length || own.some((i) => !i || !keyOfInput.has(i))) return NOT_WHOLE;
  return { parts: own.map((i) => keyOfInput.get(i!)!), targets };
}
/** The Metrics this person sees, by id. */
export async function seenMetrics(actor: Actor): Promise<Map<number, Metric>> {
  const all = await getMetrics(actor.workspaceId);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, all);
  return new Map(all.filter((m) => seen.has(m.id)).map((m) => [m.id, m]));
}

/** What this person may put into a Pack (anyone but Guests): the Metrics they see, the Workspace's own Metric Catalog
 * entries, its Dashboard, Deck and Workflow Templates, View Designs and Themes. Names only. */
export async function exportOptions(actor: Actor): Promise<ExportOptions> {
  assertMayExport(actor);
  const ws = actor.workspaceId;
  const [metrics, cat, tpl, des, thm, lks, boards, ownDecks, flows] = await Promise.all([
    seenMetrics(actor),
    db().from("catalog_metrics").select("id, name, category").eq("workspace_id", ws).order("name"),
    db().from("team_templates").select("id, kind, name, body").eq("workspace_id", ws).in("kind", ["dashboard", "deck", "workflow"]).order("name"),
    db().from("view_designs").select("id, name").eq("workspace_id", ws).order("name"),
    db().from("themes").select("id, name, slides").eq("workspace_id", ws).order("name"),
    db().from("app_looks").select("num, name").eq("workspace_id", ws).order("name"),
    visibleDashboards(ws, actor.personId),
    db().from("decks").select("id, name").eq("workspace_id", ws).eq("owner_id", actor.personId).is("archived_at", null).order("name"),
    db().from("workflows").select("id, name").eq("workspace_id", ws).order("name"),
  ]);
  // Only what the person may turn into a template: a dashboard they may change, their own decks, the Workspace's Workflows.
  const editable = boards.filter((d) => !d.archived_at && (d.role === "owner" || d.role === "editor") && (d as { kind?: string }).kind !== "story");
  const opt = (rows: { id: unknown; name: unknown }[] | null, detail: (r: Record<string, unknown>) => string = () => "") => (rows ?? []).map((r) => ({ id: Number(r.id), name: String(r.name), detail: detail(r as Record<string, unknown>) }));
  // A template made from an Offered Metric is listed only while its Offers still reach beyond the members.
  const safeTpl = await packSafeTemplates(actor, tpl.data ?? []);
  const of = (kind: string) => safeTpl.filter((r) => r.kind === kind);
  return {
    metrics: [...metrics.values()].sort((a, b) => a.name.localeCompare(b.name)).map((m) => ({ id: m.id, name: m.name, detail: m.total ? "Total" : m.formula ? "Derived Metric" : `by ${m.period}` })),
    catalog: opt(cat.data, (r) => String(r.category)),
    dashboards: opt(of("dashboard")), decks: opt(of("deck")), workflows: opt(of("workflow")),
    designs: opt(des.data),
    liveDashboards: opt(editable.map((d) => ({ id: d.id, name: d.name }))), liveDecks: opt(ownDecks.data), liveWorkflows: opt(flows.data),
    // Only a flag per Theme goes with the page: the picture comes through `themeLogoForExport` when one is picked.
    looks: (lks.data ?? []).map((r) => ({ id: Number(r.num), name: String(r.name), detail: "" })),
    hierarchies: (await exportHierarchyOptions(actor)).map((h) => ({ id: h.id, name: h.name, detail: `${h.items} Item${h.items === 1 ? "" : "s"}` })),
    themes: (thm.data ?? []).map((r) => { const has = cleanLogo((r.slides as { logo?: unknown } | null)?.logo, PACK_LOGO_MAX_BYTES) !== null; return { id: Number(r.id), name: String(r.name), detail: has ? "has a logo" : "", ...(has ? { hasLogo: true } : {}) }; }),
  };
}

type Row = Record<string, unknown>;

/** The cleaned logo of one of the Workspace's Themes, for the Export dialog's preview, or null when there is none that
 * a Pack may hold. Only a Theme of the actor's Workspace is found. */
export async function themeLogoForExport(actor: Actor, themeId: number): Promise<string | null> {
  assertMayExport(actor);
  if (typeof themeId !== "number" || !Number.isInteger(themeId)) return null;
  const { data } = await db().from("themes").select("slides").eq("workspace_id", actor.workspaceId).eq("id", themeId).maybeSingle();
  return cleanLogo((data?.slides as { logo?: unknown } | null)?.logo, PACK_LOGO_MAX_BYTES);
}

/** What else the person chose about the file: `tags: false` leaves the Tags of Metrics out (they go in by default),
 * `guide` is what they wrote under "Describe your Pack", `comesFrom` where each number comes from, by what was
 * picked (a number it does not name is typed by a person; without it the file says nothing of numbers), and `setUp`
 * what they wrote under "Set-up questions". */
export type ExportOptionsChosen = { /** False leaves Totals over a Repeat out, where the rest of the kit cannot hold a Repeat. */ repeats?: boolean; tags?: boolean; guide?: PackGuideText; comesFrom?: ComesFromChoice; setUp?: PackSetUpChoice; /** "Who does what": a Position name per line. */ positions?: ExportPosition[]; /** What the person decided about the name check. */ names?: NameDecisions };

// A manifest that passes, so that the checks which need the whole file are reached before the person's own is complete.
const CHECKED_AS: ExportManifest = { id: "check/set-up", name: "Check", version: "1.0.0", summary: "Check", author: "Check", license: "CC-BY-4.0" };

/** What a Pack may not hold of the set-up questions written for this pick, field by field (anyone who may export);
 * nothing is written. */
export async function checkExportSetUp(actor: Actor, choice: ExportChoice, setUp: PackSetUpChoice): Promise<PackSetUpProblem[]> {
  const { pack, picked } = await gatherPack(actor, CHECKED_AS, choice);
  return setUpProblems(pack, picked, setUp);
}

/** Makes a Pack of what the person picked: each item as its format writes it, keyed by its key in the Pack it came
 * from or by its name, in the order of their keys, so exporting what a Pack installed gives the same file again.
 * A guide the person wrote, and where each number comes from, go in with it and make the file ziffr.pack/2; set-up
 * questions make it ziffr.pack/3; without any of them it stays ziffr.pack/1.
 * Checked as any Pack before it is given out. */
export async function exportPack(actor: Actor, manifest: ExportManifest, choice: ExportChoice, chosen: ExportOptionsChosen = {}): Promise<ExportResult> {
  const { result, hits } = await built(actor, manifest, choice, chosen);
  if (hits.length) throw new Error(`The Starter Kit cannot be downloaded yet: it names ${[...new Set(hits.flatMap((h) => h.words))].slice(0, 10).map((w) => `“${w}”`).join(", ")}. Change the text, or confirm that the word is not about a person.`);
  return result();
}

/** The file as `exportPack` would hand it out, and what the name check finds in it. */
export async function builtPack(actor: Actor, manifest: ExportManifest, choice: ExportChoice, chosen: ExportOptionsChosen = {}): Promise<ExportResult> {
  return (await built(actor, manifest, choice, chosen)).result();
}

async function built(actor: Actor, manifest: ExportManifest, choice: ExportChoice, chosen: ExportOptionsChosen): Promise<{ hits: NameHit[]; result: () => ExportResult }> {
  assertMayExport(actor);
  const { guide, problems } = guideFromText(chosen?.guide);
  if (problems.length) {
    const [p] = problems;
    const where = PACK_GUIDE_SECTIONS.find((s) => s.key === p.section)?.title;
    throw new Error(`The Starter Kit cannot be made: ${where ? `in “${where}”${p.line ? `, line ${p.line}` : ""}: ` : ""}${p.message}`);
  }
  let gathered = await gatherPack(actor, manifest, choice, chosen);
  // A template may read the entry of a Repeat where one Metric is needed: the Totals over it are left out then, and said.
  if (gathered.pack.repeats && !checkPack(JSON.stringify(gathered.pack)).ok) gathered = await gatherPack(actor, manifest, choice, { ...chosen, repeats: false });
  const { pack: made, leftOut, picked } = gathered;
  const said = made.contents.metrics?.some((x) => x.comesFrom) ?? false;
  const asked = withSetUp(made, picked, chosen?.setUp);
  // Each format holds all the one before it holds: the newest one needed wins.
  const pack: Pack = {
    ...asked.pack,
    ...(!asked.used && asked.pack.format === PACK_FORMAT && (guide || said) ? { format: PACK_FORMAT_2 } : {}),
    ...(guide ? { guide } : {}),
  };
  // The format's length limits hold before and after the texts change, so no one can try thousands of words at once.
  const held = () => {
    const res = checkPack(JSON.stringify(pack));
    if (!res.ok) throw new Error(`The Starter Kit cannot be made: ${res.problems[0].path ? `${res.problems[0].path} ` : ""}${res.problems[0].message}`);
  };
  held();
  const hits = checkNames(pack, await checkWords(actor.workspaceId), chosen?.names, seesEveryName(actor));
  held();
  const result = () => {
    const text = `${JSON.stringify(pack, null, 2)}\n`;
    const res = checkPack(text);
    if (!res.ok) throw new Error(`The Starter Kit cannot be made: ${res.problems[0].path ? `${res.problems[0].path} ` : ""}${res.problems[0].message}`);
    return { text, fileName: `${pack.id.split("/").pop() || "pack"}.pack.json`, leftOut };
  };
  return { hits, result };
}

/** Totals over a Repeat that a kit brought (spec 0058): which entry is made once per line, from the places kept with
 * that install. Both entries have to be picked. */
function repeatTotals(entries: { src: "metric" | "catalog"; m: Row; key: string }[], installs: ReadonlyMap<number, { places?: unknown }>, allowed: boolean) {
  const repeats: PackRepeat[] = [];
  const byPlace = new Map<string, string>();
  const perOf = new Map<string, string>();
  const overRepeat = (total: Row, of: string): string | { key: string } => {
    if (!allowed) return "Its Total adds up a Repeat, which this Starter Kit cannot hold together with its templates.";
    const part = entries.find((x) => x.src === "catalog" && x.m.pack_key === of && x.m.pack_install_id === total.pack_install_id);
    if (!part) return NOT_WHOLE;
    const places = readPlaces(installs.get(Number(total.pack_install_id))?.places);
    const per = places?.metrics.find((x) => x.key === of)?.per;
    const found = places?.repeats.find((r) => r.key === per);
    const name = found ? plain(found.name, PACK_POSITION_LIMITS.name) : null;
    if (!found || !name) return "Its Total adds up a Repeat that this Workspace no longer knows.";
    const place = `${Number(total.pack_install_id)}:${per}`;
    let key = byPlace.get(place);
    if (!key) {
      key = found.key;
      for (let n = 2; repeats.some((r) => r.key === key); n++) key = `${found.key.slice(0, 36)}-${n}`;
      const question = found.question ? plain(found.question, 200) : null;
      repeats.push({ key, name, ...(found.max ? { max: found.max } : {}), ...(question ? { question } : {}) });
      byPlace.set(place, key);
    }
    perOf.set(part.key, key);
    return { key: part.key };
  };
  return { repeats, perOf, overRepeat };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The picked Hierarchies as the kit holds them. One with a name the format does not take is left out whole, and said. */
async function gatherHierarchies(actor: Actor, choice: ExportChoice, leftOut: ExportResult["leftOut"]): Promise<PackHierarchy[]> {
  const ids = [...new Set((Array.isArray(choice?.hierarchies) ? choice.hierarchies : []).filter((id) => typeof id === "string" && UUID.test(id)))].slice(0, PACK_HIERARCHY_LIMITS.hierarchies);
  if (!ids.length) return [];
  const kit = hierarchyKit();
  if (!kit) {
    leftOut.push({ name: "Hierarchies", why: NO_HIERARCHIES });
    return [];
  }
  const read = await kit.read(actor, ids);
  leftOut.push(...read.leftOut);
  const fits = (s: string, max: number) => plain(s, max) === s;
  return read.hierarchies.filter((h) => {
    const names = [h.name, ...h.items.map((i) => i.name), ...h.numbers.flatMap((n) => [n.name, ...(n.scale ?? []).map((x) => x.label)])];
    const ok = h.items.length > 0 && names.every((n) => fits(n, PACK_HIERARCHY_LIMITS.name)) && h.numbers.every((n) => !n.unit || fits(n.unit, PACK_HIERARCHY_LIMITS.unit));
    if (!ok) leftOut.push({ name: h.name, why: "It has no items, or one of its names holds something a Starter Kit may not, such as a web address." });
    return ok;
  });
}

/** The Hierarchies the Export dialog offers: none where they cannot be put in. */
export async function exportHierarchyOptions(actor: Actor): Promise<{ id: string; name: string; items: number }[]> {
  assertMayExport(actor);
  return (await hierarchyKit()?.list(actor)) ?? [];
}

/** A template a Pack is gathered from, as a row of `team_templates` has it. */
export type PackTemplateRow = { id: number; kind: "dashboard" | "deck" | "workflow" | "widget"; name: string; description: string; slots: Slot[]; body: unknown; pack_key: string | null; /** For a widget, what it was taken from, as `taken_from` names it. */ source?: "widget" | "saved-widget" };
/** The `body` of a widget's row: what its Widget Template draws, and its size. */
export type PackWidgetBody = { view: string; metricSlots: number[]; settings: WidgetSettings; title: string | null; w: number; h: number };

/** What a Pack Draft brings to a gathering that Export as Pack has not (spec 0073). Made by the core only, never from a
 * browser: `templates` stand for the team templates picked (made in memory from the real things); `held` are the Metrics
 * and Themes the Pack has already, by “metric:12” or “theme:3”, with their keys, so they are named and not written
 * again; `taken` is every key in use; `designs` the Pack's View Designs, by their canonical text; `preferred` the key to
 * give a thing, by what was picked. */
export type PackGatherFrom = { templates?: PackTemplateRow[]; held?: ReadonlyMap<string, string>; taken?: Iterable<string>; designs?: ReadonlyMap<string, string>; preferred?: ReadonlyMap<string, string> };

/** The picked Themes as the kit holds them; a logo of its own stays out unless it is the kit's one logo. */
function themeFilesOf(themes: { r: Row; key: string }[], logo: string | null, leftOut: ExportResult["leftOut"], sources: Map<string, string>): Pack["contents"]["themes"] {
  const themeFiles: Pack["contents"]["themes"] = [];
  for (const { r, key } of themes) {
    const own = (r.slides as { logo?: unknown } | null)?.logo;
    const usesPackLogo = logo !== null && cleanLogo(own, PACK_LOGO_MAX_BYTES) === logo;
    if (own && !usesPackLogo) leftOut.push({ name: String(r.name), why: "Its own logo stays out unless it is the Starter Kit's one logo." });
    const file = themeToFile(r.name, r.tokens as ThemeTokens, r.slides as Partial<ThemeSlides> | null, usesPackLogo);
    if (keep(file, checkThemeFileValue(file, new Map(), logo ? "pack-with-logo" : "pack-without-logo"), file.name, leftOut)) { themeFiles.push({ key, theme: file }); sources.set(key, `theme:${r.id}`); }
  }
  return themeFiles;
}

/** The Ask for a note setting an entry carries: only the setting, never a note; a computed number asks for none (spec 0064). */
const askOf = (m: Row, formula: unknown, total: unknown) => (!formula && !total && isAskNote(m.ask_note) && m.ask_note !== ASK_NOTE_DEFAULT ? m.ask_note : null);
/** The lowest Metric format that holds the entry, so an older Ziffr reads every other (specs 0060, 0064, 0119). */
const formatOf = (ask: unknown, note: unknown, hidden: boolean, rating = false) => (hidden ? { format: "ziffr.metric/6" as const, hidden: true } : { format: ask ? "ziffr.metric/5" as const : rating ? "ziffr.metric/4" as const : note ? "ziffr.metric/2" as const : "ziffr.metric/1" as const });

/** The ids gathered of one kind: what was picked, and what the picked live things bring. */
function pickedIds(k: ExportKind, choice: ExportChoice, live: LiveGathered | null, rowsGiven: boolean): number[] {
  const asPicked = [...new Set((Array.isArray(choice?.[k]) ? choice[k]! : []).map(Number).filter(Number.isInteger))].slice(0, 50);
  if (k === "metrics") return [...new Set([...asPicked, ...(live?.metricIds ?? [])])];
  const kind = k === "dashboards" ? "dashboard" : k === "decks" ? "deck" : k === "workflows" ? "workflow" : null;
  // Only live rows have ids below zero: a browser cannot name one.
  return [...asPicked.filter((id) => id > 0 || rowsGiven), ...(live?.rows ?? []).filter((r) => r.kind === kind).map((r) => r.id)];
}

/** Writes what only live things bring: which dashboard a Snapshot step sends, and the named Positions. */
async function writeLive(actor: Actor, pack: Pack, who: WhoPicked, picked: ReadonlyMap<string, string>, sources: ReadonlyMap<string, string>, positions: ExportOptionsChosen["positions"], leftOut: ExportResult["leftOut"]) {
  linkLive(pack, who, sources);
  if (!positions?.length) return;
  const keys = new Map([...picked, ...sources].map(([key, ref]) => [ref, key] as const));
  await placePositions(actor.workspaceId, actor.personId, pack, { ...who, neutral: !seesEveryName(actor) }, keys, positions, leftOut);
}

/** The head of the file, from what was typed; `checkPack` holds it to the format's rules. */
function headOf(manifest: ExportManifest): Pick<Pack, "format" | "id" | "name" | "version" | "summary" | "author" | "license"> {
  return {
    format: PACK_FORMAT, id: String(manifest?.id ?? ""), name: String(manifest?.name ?? "").trim(), version: String(manifest?.version ?? "").trim(),
    summary: String(manifest?.summary ?? "").replace(/\s+/g, " ").trim(), author: { name: String(manifest?.author ?? "").trim() },
    license: (PACK_LICENSES as readonly string[]).includes(String(manifest?.license)) ? (manifest.license as Pack["license"]) : "CC-BY-4.0",
  };
}

/** The Pack of what the person picked, as it would be written and before the whole of it is checked: only what they may
 * put into a file, what had to stay out, and for each Metric Catalog entry of it, by its key, what was picked for it
 * (“metric:12” or “catalog:7”), and likewise in `sources` for each template and Theme (“deck:3”). */
export async function gatherPack(actor: Actor, manifest: ExportManifest, choice: ExportChoice, chosen: ExportOptionsChosen = {}, from: PackGatherFrom = {}): Promise<{ pack: Pack; leftOut: ExportResult["leftOut"]; picked: Map<string, string>; sources: Map<string, string>; who: WhoPicked }> {
  assertMayExport(actor);
  const ws = actor.workspaceId;
  const leftOut: ExportResult["leftOut"] = [];
  const seen = await seenMetrics(actor);
  // Live things picked (spec 0058) become templates in memory, and the Metrics they show come along. A Pack Draft brings
  // its own rows.
  const live = from.templates ? null : await gatherLive(actor, choice ?? {}, seen);
  leftOut.push(...(live?.leftOut ?? []));
  const ids = (k: ExportKind) => pickedIds(k, choice, live, Boolean(from.templates));
  // Security: see `seesEveryName`. A Pack Draft keeps its keys, so it can be updated.
  const neutral = !seesEveryName(actor) && !from.templates && !from.held;
  const used = new Set<string>(from.taken);
  const sources = new Map<string, string>();
  /** The Pack's own things of one kind, by the Workspace id they were taken from. */
  const held = (kind: string) => [...(from.held ?? [])].flatMap(([ref, key]) => (ref.startsWith(`${kind}:`) ? [[Number(ref.slice(kind.length + 1)), key] as const] : []));
  const keyFor = (preferred: unknown, name: string) => {
    let k = neutral ? "item" : typeof preferred === "string" && new RegExp(KEY).test(preferred) ? preferred : slug(name);
    for (let n = 2; used.has(k); n++) k = `${k.slice(0, 36)}-${n}`;
    used.add(k);
    return k;
  };
  // Only rows of the actor's Workspace, by the ids picked: an id of another Workspace finds nothing. In the order of
  // their ids, so the keys and the left-out list come out the same every time.
  const rows = async (table: string, idList: number[], cols: string) => {
    if (!idList.length) return [] as Row[];
    const { data } = await db().from(table).select(cols).eq("workspace_id", ws).in("id", idList).order("id");
    return (data ?? []) as unknown as Row[];
  };
  const installs = new Map(((await db().from("pack_installs").select("id, manifest").eq("workspace_id", ws)).data ?? []).map((r) => [Number(r.id), (r.manifest ?? {}) as { name?: string; places?: unknown }]));

  // The Pack's one logo: a Theme's of this Workspace or an uploaded picture, held to the checks every logo meets.
  let logo: string | null = null;
  const wanted = manifest?.logo as { themeId?: unknown; data?: unknown } | undefined;
  if (wanted && typeof wanted === "object") {
    let raw: unknown;
    if (wanted.themeId !== undefined) raw = ((await rows("themes", (typeof wanted.themeId === "number" && Number.isInteger(wanted.themeId) ? [wanted.themeId] : []), "id, slides"))[0]?.slides as { logo?: unknown } | undefined)?.logo;
    else raw = wanted.data;
    logo = cleanLogo(raw, PACK_LOGO_MAX_BYTES);
    if (!logo) leftOut.push({ name: "Logo", why: logoProblem(raw, PACK_LOGO_MAX_BYTES) ?? "There is no picture to use." });
  }

  // Themes and View Designs first: templates name them by key.
  const themes = (await rows("themes", ids("themes"), "id, name, tokens, slides, pack_key")).map((r) => ({ r, key: keyFor(from.preferred?.get(`theme:${r.id}`) ?? r.pack_key, String(r.name)) }));
  const themeKey = new Map([...held("theme"), ...themes.map((t) => [Number(t.r.id), t.key] as const)]);
  const designs = (await rows("view_designs", ids("designs"), "id, name, body, pack_key")).map((r) => ({ r, key: keyFor(r.pack_key, String(r.name)) }));
  const designKey = new Map([...(from.designs ?? []), ...designs.map((d) => [canonical(d.r.body), d.key] as const)]);

  // Metrics and catalog entries: the entries a Pack holds. A formula names others by their key in this Pack.
  // A Metric calculated from offered numbers is never in a Pack (spec 0104 decision 12): a Pack must work in a Workspace that has no such Offer. One that
  // is calculated from it then says its input is not in the Pack, as for any left-out Metric.
  const usable = leaveOutOfferedCalculations(ids("metrics"), seen, leftOut);
  const metricRows = ids("metrics").filter((id) => usable.has(id)).map((id) => usable.get(id)!);
  for (const id of ids("metrics")) if (!seen.has(id)) leftOut.push({ name: `Metric ${id}`, why: "You do not see it." });
  const catRows = await rows("catalog_metrics", ids("catalog"), "id, category, name, description, calculation_note, ask_note, hidden_from_lists, unit, unit_position, format, decimals, period, submission_rule, polarity, target_min, target_max, sources, aggregation, industries, segments, formula, tags, total, pack_key, pack_install_id, kind, scale");
  const entries = [
    ...metricRows.map((m) => ({ src: "metric" as const, m: m as unknown as Row, key: keyFor(from.preferred?.get(`metric:${m.id}`), m.name), slugOrKey: m.slug })),
    ...catRows.map((r) => ({ src: "catalog" as const, m: r, key: keyFor(r.pack_key, String(r.name)), slugOrKey: String(r.pack_key ?? "") })),
  ];
  // The Tags a Metric carries, as this person sees them (only Metrics they see are in the file, so only Tags they see through
  // one of those): never a Tag of a Metric that was not picked, and nothing of a Tag only hidden Metrics carry.
  const seenTags = chosen?.tags === false || !metricRows.length ? new Map<number, string[]>() : (await tagSight(actor)).namesByMetric;
  const keyOfInput = new Map(entries.filter((e) => e.slugOrKey).map((e) => [e.slugOrKey, e.key]));
  // Metrics the Pack has already are named by their keys, as long as the person still sees them.
  const heldMetrics = held("metric").filter(([id]) => usable.has(id));
  for (const [id, key] of heldMetrics) keyOfInput.set(usable.get(id)!.slug, key);
  const metrics: Pack["contents"]["metrics"] = [];
  const lists = metricRows.some((m) => m.total) ? await readParts(ws) : {};
  const slugOf = new Map([...seen.values()].map((m) => [m.id, m.slug]));
  const picked = new Map<string, string>();
  const { repeats, perOf, overRepeat } = repeatTotals(entries, installs, chosen.repeats !== false);
  for (const e of entries) {
    const m = e.m;
    const name = plain(m.name, 120);
    if (!name) { leftOut.push({ name: String(m.name), why: "Its name holds something a Starter Kit may not, such as a web address." }); continue; }
    const kept = m.total ? totalEntry(m, e.src, lists, slugOf, keyOfInput, overRepeat) : null;
    if (typeof kept === "string") { leftOut.push({ name, why: kept }); continue; }
    const total: PackTotal | undefined = kept ?? undefined;
    let formula: string | undefined;
    if (m.formula && !total) {
      const inputs = [...String(m.formula).matchAll(/\{([a-z0-9-]+)\}/g)].map((x) => x[1]);
      const missing = inputs.filter((i) => !keyOfInput.has(i));
      if (missing.length) { leftOut.push({ name, why: "It is computed from Metrics that are not in the Starter Kit: add them too." }); continue; }
      formula = String(m.formula).replace(/\{([a-z0-9-]+)\}/g, (_x, i: string) => `{${keyOfInput.get(i)}}`);
    }
    const description = plain(m.description, 1000);
    const note = packNote(m.calculation_note, name, leftOut);
    const unit = plain(m.unit, 20);
    const category = e.src === "catalog" && m.category !== (installs.get(Number(m.pack_install_id))?.name ?? "") ? plain(m.category, 60) : null;
    const tags = chosen?.tags === false ? [] : packTags(e.src === "metric" ? seenTags.get(Number(m.id)) : m.tags, name, leftOut);
    const ask = askOf(m, formula, total);
    const hidden = m.hidden_from_lists === true;
    const file: MetricFile = {
      // The newer format only for an entry that says how it is calculated or when to ask for a note, so an older Ziffr reads every other (specs 0060, 0064).
      ...formatOf(ask, note, hidden, m.kind === "rating"), name, ...(m.kind === "rating" ? { kind: "rating" as const, scale: m.scale as MetricFile["scale"] } : {}), ...(ask ? { askForNote: ask } : {}),
      ...(description ? { description } : {}),
      ...(note ? { calculationNote: note } : {}),
      ...(category ? { category } : {}),
      ...(Array.isArray(m.industries) && m.industries.length ? { industries: m.industries as string[] } : {}),
      ...(Array.isArray(m.segments) && m.segments.length ? { segments: m.segments as string[] } : {}),
      ...(tags.length ? { tags } : {}),
      period: m.period as MetricFile["period"], aggregation: m.aggregation as MetricFile["aggregation"], polarity: m.polarity as MetricFile["polarity"],
      ...(unit ? { unit } : {}),
      unitPosition: m.unit_position as MetricFile["unitPosition"], valueFormat: m.format as MetricFile["valueFormat"], decimals: Number(m.decimals), submissionRule: choiceOf(m as { submission_rule: PeriodChoice; in_period_aggregation?: string | null }) as MetricFile["submissionRule"],
      ...ownTargets(m, total),
      ...(m.attainment_method ? { attainmentMethod: m.attainment_method as MetricFile["attainmentMethod"] } : {}),
      ...filledBy(m, formula, total),
    };
    if (!keep(file, checkMetricFileValue(file), name, leftOut)) continue;
    const ref = `${e.src}:${Number(m.id)}`;
    picked.set(e.key, ref);
    // A computed number's origin is its formula; every other one says where it comes from, when the file says it at all.
    metrics.push({ key: e.key, metric: file, ...(total ? { total } : {}), ...(chosen?.comesFrom !== undefined && !formula && !total ? { comesFrom: comesFromOf(chosen.comesFrom, ref, name) } : {}) });
  }
  const entryKeys = dropPartTotals(metrics, heldMetrics, picked, leftOut);
  // Only what a Total still adds up is made once per line.
  const overKeys = new Set(metrics.flatMap((x) => (x.total?.of ? [x.total.of] : [])));
  for (const x of metrics) if (overKeys.has(x.key)) x.per = perOf.get(x.key);
  const usedRepeats = repeats.filter((r) => metrics.some((x) => x.per === r.key));
  const hierarchies = await gatherHierarchies(actor, choice, leftOut);
  const hiddenKeys = new Set(metrics.filter((x) => x.metric.hidden).map((x) => x.key));
  const ratingKeys = new Set([...metrics.filter((x) => x.metric.kind === "rating").map((x) => x.key), ...heldMetrics.filter(([id]) => usable.get(id)!.kind === "rating").map(([, key]) => key)]);
  const suggestFor = (s: Slot) => {
    // A hidden Metric is drawn nowhere (spec 0119), so no Slot suggests its entry.
    if (s.suggests && entryKeys.has(s.suggests) && !hiddenKeys.has(s.suggests)) return s.suggests;
    const id = (s.exampleIds ?? []).find((x) => seen.has(x));
    const k = id === undefined ? undefined : keyOfInput.get(seen.get(id)!.slug);
    return k && entryKeys.has(k) && !hiddenKeys.has(k) ? k : undefined;
  };
  const slotsOf = (slots: Slot[]) => slots.map((s, i) => { const sg = suggestFor(s); return { label: plain(s.label, 60) || `Metric ${i + 1}`, ...(s.multiple ? { multiple: true } : {}), ...(sg ? { suggests: sg } : {}) }; });

  const tpl: Row[] = from.templates ?? [...(await packSafeTemplates(actor, await rows("team_templates", [...ids("dashboards"), ...ids("decks"), ...ids("workflows")].filter((id) => id > 0), "id, kind, name, description, slots, body, pack_key"))), ...(live?.rows ?? [])];
  const dashboards: Pack["contents"]["dashboards"] = [];
  const decks: Pack["contents"]["decks"] = [];
  const workflows: Pack["contents"]["workflows"] = [];
  const widgets: Pack["contents"]["widgets"] = [];
  for (const r of tpl) {
    const name = plain(r.name, 80);
    if (!name) { leftOut.push({ name: String(r.name), why: "Its name holds something a Starter Kit may not, such as a web address." }); continue; }
    const description = plain(r.description, 300);
    const head = { name, ...(description ? { description } : {}) };
    const key = keyFor(r.pack_key, name);
    if (r.kind === "dashboard" && ids("dashboards").includes(Number(r.id))) {
      const body = r.body as DashboardTemplateBody;
      const file: DashboardTemplateFile = {
        format: "ziffr.dashboard-template/1", ...head, slots: slotsOf(r.slots as Slot[]),
        widgets: body.widgets.filter((w) => (TEMPLATE_VIEWS as readonly string[]).includes(w.view) || isGoalView(w.view)).map((w) => ({
          view: w.view as DashboardTemplateFile["widgets"][number]["view"], slots: w.metricSlots, ...titleOf(w.title), x: w.x, y: w.y, w: w.w, h: w.h, ...settingsOf(w.settings, designKey),
        })),
      };
      const bound = ownGoalsOnly(file, ratingKeys, name, leftOut);
      if (bound && keep(bound, checkDashboardTemplateFileValue(bound), name, leftOut)) { dashboards.push({ key, template: bound }); sources.set(key, `dashboard:${r.id}`); noteFonts(body, name, leftOut); }
    } else if (r.kind === "deck" && ids("decks").includes(Number(r.id))) {
      const body = r.body as DeckTemplateBody;
      const theme = body.themeId ? themeKey.get(Number(body.themeId)) : undefined;
      if (body.made) {
        // A `theme` the stored file names is a key of the Pack it came from; this Pack names its own Theme or none.
        const { theme: _theme, description: _description, ...made } = body.made; // eslint-disable-line @typescript-eslint/no-unused-vars
        const file = { ...made, ...head, slots: slotsOf(r.slots as Slot[]), ...(theme ? { theme } : {}) };
        if (keep(file, checkDescribedDeckTemplateFileValue(file), name, leftOut)) { decks.push({ key, template: file }); sources.set(key, `deck:${r.id}`); noteFonts(body, name, leftOut); }
        continue;
      }
      const file = deckFile({ ...head, slots: slotsOf(r.slots as Slot[]), ...(theme ? { theme } : {}), slides: body.slides.map((s) => ({ ...(s.cover ? { cover: true } : {}), shapes: s.shapes.flatMap((sh) => slideShapeOf(sh, designKey)) })) });
      if (keep(file, checkDeckTemplateFileValue(file), name, leftOut)) { decks.push({ key, template: file }); sources.set(key, `deck:${r.id}`); noteFonts(body, name, leftOut); }
    } else if (r.kind === "workflow" && ids("workflows").includes(Number(r.id))) {
      const b = r.body as WorkflowTemplateBody;
      const file: WorkflowTemplateFile = { format: (b.steps as { type: string }[]).some((s) => s.type === "tell") ? "ziffr.workflow-template/2" : "ziffr.workflow-template/1", ...head, dueWorkingDays: b.dueWorkingDays, steps: b.steps.map((s) => (s.type === "approve" ? { type: "approve", approvers: s.approvers, ...(s.values ? { values: s.values } : {}), ...(s.nobodyElse ? { nobodyElse: s.nobodyElse } : {}) } : s)) };
      if (keep(file, checkWorkflowTemplateFileValue(file), name, leftOut)) { workflows.push({ key, template: file }); sources.set(key, `workflow:${r.id}`); }
    } else if (r.kind === "widget" && from.templates) {
      // Only rows built by the caller (a Pack Draft): Export as Pack offers no widgets, and reads none by id.
      const file = widgetFile(head, slotsOf(r.slots as Slot[]), r.body as PackWidgetBody, designKey);
      if (keep(file, checkWidgetTemplateFileValue(file), name, leftOut)) { widgets.push({ key, template: file }); sources.set(key, `${r.source}:${r.id}`); }
    }
  }
  const views: Pack["contents"]["views"] = [];
  for (const d of designs) if (keep(d.r.body, checkViewDesignValue(d.r.body).ok ? { ok: true, value: d.r.body } : { ok: false, problems: [] }, String(d.r.name), leftOut)) views.push({ key: d.key, design: d.r.body as ViewDesign });
  const themeFiles = themeFilesOf(themes, logo, leftOut, sources);

  const looks = await gatherLooks(ws, ids("looks"), (r) => { const k = keyFor(from.preferred?.get(`look:${r.num}`) ?? r.pack_key, String(r.name)); sources.set(k, `look:${r.num}`); return k; }, leftOut);

  const byKey = <T extends { key: string }>(xs: T[]) => [...xs].sort((a, b) => a.key.localeCompare(b.key));
  const contents: Pack["contents"] = Object.fromEntries(Object.entries({ metrics, dashboards, decks, workflows, widgets, views, themes: themeFiles, looks }).filter(([, xs]) => xs!.length).map(([k, xs]) => [k, byKey(xs as { key: string }[])]));
  const [major, minor] = ZIFFR_VERSION.split(".");
  const tags = typedPackTags(manifest?.tags);
  const pack: Pack = {
    ...headOf(manifest),
    ...(usedRepeats.length ? { repeats: usedRepeats } : {}), ...(hierarchies.length ? { hierarchies } : {}),
    ...(tags.length ? { tags } : {}), ...(logo ? { logo } : {}), ziffr: `>=${major}.${minor}`, contents,
  };
  if (pack.repeats) pack.format = PACK_FORMAT_2;
  const who = whoPicked(pack, picked, sources, seen, live);
  if (live) await writeLive(actor, pack, who, picked, sources, chosen.positions, leftOut);
  holdToContent(pack);
  return { pack, leftOut, picked, sources, who };
}

/** A Snapshot step of a live Workflow names the dashboard of the same file it sends; that, and a Tell step, need the
 * second format of a Workflow Template and of the Pack. */
function linkLive(pack: Pack, who: WhoPicked, sources: ReadonlyMap<string, string>) {
  const keyOf = new Map([...sources].map(([key, ref]) => [ref, key]));
  for (const x of pack.contents.workflows ?? []) {
    const flow = who.workflows.find((w) => w.ref === sources.get(x.key));
    for (const { at, step } of flow?.steps ?? []) {
      const file = x.template.steps[at] as { type?: string; dashboard?: string } | undefined;
      if (step.type !== "send_snapshot" || file?.type !== "send_snapshot") continue;
      const key = keyOf.get(`dashboard:-${step.dashboardId}`);
      if (!key) continue;
      file.dashboard = key;
      x.template.format = "ziffr.workflow-template/2";
    }
    if (x.template.steps.some((s) => s.type === "tell")) x.template.format = "ziffr.workflow-template/2";
  }
  if ((pack.contents.workflows ?? []).some((x) => x.template.format === "ziffr.workflow-template/2")) pack.format = PACK_FORMAT_2;
}

/** What of the file has places for people: its Metrics, and the live dashboards and Workflows in it. */
function whoPicked(pack: Pack, picked: ReadonlyMap<string, string>, sources: ReadonlyMap<string, string>, seen: ReadonlyMap<number, Metric>, live: LiveGathered | null): WhoPicked {
  const metrics = new Map<string, Metric>();
  for (const ref of picked.values()) {
    const m = ref.startsWith("metric:") ? seen.get(Number(ref.slice(7))) : undefined;
    if (m) metrics.set(ref, m);
  }
  const rows = new Map((live?.rows ?? []).map((r) => [`${r.kind}:${r.id}`, r]));
  const inFile = new Set([...(pack.contents.dashboards ?? []), ...(pack.contents.workflows ?? [])].map((x) => x.key));
  const refs = [...sources].filter(([key]) => inFile.has(key)).flatMap(([, ref]) => (rows.has(ref) ? [ref] : []));
  return {
    metrics,
    dashboards: refs.filter((r) => r.startsWith("dashboard:")).map((ref) => ({ ref, id: -rows.get(ref)!.id, name: rows.get(ref)!.name })),
    workflows: refs.filter((r) => r.startsWith("workflow:")).map((ref) => ({ ref, name: rows.get(ref)!.name, ownerId: live!.owners.get(-rows.get(ref)!.id) ?? "", steps: live!.steps.get(-rows.get(ref)!.id) ?? [] })),
  };
}

/** What the dialog shows before the download: "Who does what" for this pick, with the Position names of the Packs it
 * came from. Nothing is written. */
export async function exportWho(actor: Actor, choice: ExportChoice): Promise<WhoDoesWhat> {
  const { who } = await gatherPack(actor, CHECKED_AS, choice);
  const installs = await installsOf(actor.workspaceId, [...who.metrics.values()].map((m) => m.id));
  return { lines: await whoLines(actor.workspaceId, actor.personId, who), offered: await offeredPositionNames(actor.workspaceId, installs) };
}

/** The installed Packs these Metrics came from: by the entry they were made from, and by the record of a Set up. */
async function installsOf(ws: string, metricIds: number[]): Promise<number[]> {
  if (!metricIds.length) return [];
  const [made, items] = await Promise.all([
    db().from("metrics").select("from_catalog_id").eq("workspace_id", ws).in("id", metricIds),
    db().from("pack_setup_items").select("setup_id").eq("workspace_id", ws).eq("kind", "metric").in("object_id", metricIds),
  ]);
  if (made.error) throw made.error;
  if (items.error) throw items.error;
  const entries = (made.data ?? []).flatMap((r) => (r.from_catalog_id ? [Number(r.from_catalog_id)] : []));
  const setups = (items.data ?? []).map((r) => Number(r.setup_id));
  const [fromEntries, fromSetups] = await Promise.all([
    db().from("catalog_metrics").select("pack_install_id").eq("workspace_id", ws).in("id", entries),
    db().from("pack_setups").select("install_id").eq("workspace_id", ws).in("id", setups),
  ]);
  if (fromEntries.error) throw fromEntries.error;
  if (fromSetups.error) throw fromSetups.error;
  return [...new Set([...(fromEntries.data ?? []).map((r) => r.pack_install_id), ...(fromSetups.data ?? []).map((r) => r.install_id)].flatMap((id) => (id ? [Number(id)] : [])))];
}

/** The name check for this pick as it would be written now, for the dialog; nothing is written. */
export async function checkExportNames(actor: Actor, manifest: ExportManifest, choice: ExportChoice, chosen: ExportOptionsChosen = {}): Promise<NameHit[]> {
  return (await built(actor, manifest, choice, chosen)).hits;
}

/** The picked saved App Looks as a Pack holds them: only looks of the actor's Workspace, by number, at most the cap. */
async function gatherLooks(ws: string, picked: number[], keyOf: (row: Row) => string, leftOut: ExportResult["leftOut"]) {
  if (!picked.length) return [];
  const { data } = await db().from("app_looks").select("num, name, look, pack_key").eq("workspace_id", ws).in("num", picked.slice(0, MAX_APP_LOOKS)).order("num");
  return (data ?? []).flatMap((r) => {
    const name = String(r.name);
    const checked = checkPackLookValue(r.look);
    if (!checked.ok || !plain(name, PACK_LOOK_LIMITS.name)) { leftOut.push({ name, why: "Its name or colours hold something a Starter Kit may not." }); return []; }
    return [{ key: keyOf(r), name, look: checked.value }];
  });
}

/** A saved widget as a Widget Template file. */
export function widgetFile(head: { name: string; description?: string }, slots: WidgetTemplateFile["slots"], b: PackWidgetBody, designKey: ReadonlyMap<string, string>): WidgetTemplateFile {
  return {
    format: WIDGET_TEMPLATE_FORMAT, ...head, slots,
    widget: { view: b.view as WidgetTemplateFile["widget"]["view"], slots: b.metricSlots, ...titleOf(b.title), w: b.w, h: b.h, ...settingsOf(b.settings, designKey) },
  };
}

/** A dashboard of a Starter Kit with its Goal widgets bound to the kit's own Goals only, and no Rating anywhere else:
 * a widget that breaks either is left out, said, with the Slots only it filled. Nothing of another Rating is carried. */
function ownGoalsOnly(file: DashboardTemplateFile, ratings: ReadonlySet<string>, name: string, leftOut: ExportResult["leftOut"]): DashboardTemplateFile | null {
  const isRating = (i: number) => ratings.has(file.slots[i]?.suggests ?? "");
  const usedBy = (w: DashboardTemplateFile["widgets"][number]) => [...w.slots, ...(w.settings?.panels ?? []).flatMap((p) => p.slot ?? [])];
  const kept = file.widgets.filter((w) => w.view === "section" || (isGoalView(w.view) ? usedBy(w).every(isRating) : !usedBy(w).some(isRating)));
  if (kept.length === file.widgets.length) return file;
  leftOut.push({ name, why: "Some of its widgets show Goals that are not in the Starter Kit, or a Rating outside a Goals widget, so they are left out. Add the Goals to take them along." });
  if (!kept.some((w) => w.view !== "section")) return null;
  const used = [...new Set(kept.filter((w) => w.view !== "section").flatMap(usedBy))].sort((a, b) => a - b);
  const at = new Map(used.map((i, n) => [i, n]));
  return {
    ...file,
    slots: used.map((i) => file.slots[i]),
    widgets: kept.map((w) => ({
      ...w,
      slots: w.slots.flatMap((i) => at.get(i) ?? []),
      ...(w.settings?.panels ? { settings: { ...w.settings, panels: w.settings.panels.map(({ slot, ...p }) => ({ ...p, ...(slot !== undefined && at.has(slot) ? { slot: at.get(slot)! } : {}) })) } } : {}),
    })),
  };
}

/** Raises a Pack to the format and Ziffr its content needs, and never lowers either: Pack Tags, `madeFor` and a
 * ziffr.theme/3 Theme need the first Ziffr that reads them, and a Widget Template needs ziffr.pack/4 and the first
 * Ziffr that reads that. */
export function holdToContent(pack: { format: string; ziffr?: string; tags?: string[]; madeFor?: string[]; setUp?: { next?: unknown }; hierarchies?: unknown[]; contents: { metrics?: { total?: PackTotal }[]; looks?: unknown[]; widgets?: unknown[]; themes?: object[]; decks?: { template: unknown }[] } }): void {
  const atLeast = (since: string) => { if (!pack.ziffr || versionBelow(pack.ziffr, since)) pack.ziffr = `>=${since}`; };
  if (pack.tags !== undefined) atLeast(TAGS_SINCE);
  if (pack.madeFor !== undefined) atLeast(MADE_FOR_SINCE);
  if (holdsTheme3(pack.contents.themes)) atLeast(THEME_3_SINCE);
  if (pack.contents.decks?.some((d) => (d.template as { format?: string } | null)?.format === DECK_TEMPLATE_FORMAT_4)) atLeast(DESCRIBED_DECKS_SINCE);
  // A Rating needs the newest format of all, which holds everything the others do.
  if (pack.contents.metrics?.some((m) => (m as { metric?: { kind?: string } }).metric?.kind === "rating")) {
    pack.format = PACK_FORMAT_10;
    atLeast(RATINGS_SINCE);
    if (pack.contents.looks?.length) atLeast(LOOKS_SINCE);
    if (pack.setUp?.next !== undefined) atLeast(NEXT_SINCE);
    if (pack.contents.widgets?.length) atLeast(WIDGETS_SINCE);
    if (pack.hierarchies?.length || pack.contents.metrics.some((m) => m.total?.parts)) atLeast(TOTAL_LISTS_SINCE);
    return;
  }
  // Hierarchies, and a Total with a list, need the newest format, which holds everything the others do.
  if (pack.hierarchies?.length || pack.contents.metrics?.some((m) => m.total?.parts)) {
    pack.format = PACK_FORMAT_7;
    atLeast(TOTAL_LISTS_SINCE);
    if (pack.contents.looks?.length) atLeast(LOOKS_SINCE);
    if (pack.setUp?.next !== undefined) atLeast(NEXT_SINCE);
    if (pack.contents.widgets?.length) atLeast(WIDGETS_SINCE);
    return;
  }
  if (pack.contents.looks?.length) {
    // App Looks need the newest format, which holds everything the others do.
    pack.format = PACK_FORMAT_6;
    atLeast(LOOKS_SINCE);
    if (pack.setUp?.next !== undefined) atLeast(NEXT_SINCE);
    if (pack.contents.widgets?.length) atLeast(WIDGETS_SINCE);
    return;
  }
  if (pack.setUp?.next !== undefined) {
    // Steps to finish outside Ziffr need the newest format; everything else keeps the oldest that holds it.
    pack.format = PACK_FORMAT_5;
    atLeast(NEXT_SINCE);
    return;
  }
  if (!pack.contents.widgets?.length) return;
  pack.format = PACK_FORMAT_4;
  atLeast(WIDGETS_SINCE);
}

/** Tags for an entry of a Pack: those that meet the Pack's rules (plain text, the Tag rules), at most 5; what stays out is said. */
/** The Metrics a person sees that a Pack may hold: those not calculated from offered numbers. The ones picked and left out are named in `leftOut`. */
function leaveOutOfferedCalculations(picked: number[], seen: Map<number, Metric>, leftOut: ExportResult["leftOut"]): Map<number, Metric> {
  const usable = new Map([...seen].filter(([, m]) => m.uses_offered_inputs !== true));
  for (const id of picked) if (seen.has(id) && !usable.has(id)) leftOut.push({ name: String(seen.get(id)!.name), why: "It is calculated from numbers offered by another Workspace, so a Starter Kit cannot carry it." });
  return usable;
}

function packTags(raw: unknown, name: string, leftOut: ExportResult["leftOut"]): string[] {
  const kept: string[] = [];
  const out: string[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    const t = normaliseTagName(r);
    if (kept.some((k) => tagKey(k) === tagKey(t))) continue;
    if (tagNameProblem(t) || !plain(t, 128) || kept.length >= TAGS_PER_ENTRY) out.push(t);
    else kept.push(t);
  }
  if (out.length) leftOut.push({ name: `Tags of ${name}`, why: `A Starter Kit entry carries at most ${TAGS_PER_ENTRY} Tags of plain words: ${out.map((t) => `“${t}”`).join(", ")} stayed out.` });
  return kept;
}

/** Whether an item passed its format's checks; if not, it is left out with the first problem. */
function keep(_file: unknown, res: FormatCheck<unknown>, name: string, leftOut: ExportResult["leftOut"]): boolean {
  if (res.ok) return true;
  leftOut.push({ name, why: res.problems[0] ? `${res.problems[0].path ? `${res.problems[0].path} ` : ""}${res.problems[0].message}` : "It does not fit the format." });
  return false;
}

/** Says that a saved template's Font Set is not in the file: a Pack holds none (spec 0078). The file is built field by
 * field, so the key never reaches it. */
function noteFonts(body: { fontSet?: string }, name: string, leftOut: ExportResult["leftOut"]) {
  const set = fontSet(body.fontSet);
  if (set) leftOut.push({ name, why: `Its Fonts (${set.name}) were left out: a Starter Kit does not carry them.` });
}

/** A widget's title as a file keeps it: only when it fits. */
export const titleOf = (t: string | null | undefined, fit: TextFit = PACK_FIT) => { const w = fit.words(t, 200); return w ? { title: w } : {}; };

/** A widget's settings as a template file keeps them: only what the format has, words that fit, a View Design by its
 * key in the Pack when it is in it, written out otherwise. */
export function settingsOf(s: WidgetSettings | undefined, designKey: ReadonlyMap<string, string>, fit: TextFit = PACK_FIT): { settings?: WidgetSettingsFile } {
  if (!s) return {};
  const out: WidgetSettingsFile = {};
  if (s.window !== undefined) out.window = s.window;
  if (s.display) out.display = s.display;
  for (const k of ["showTarget", "showForecast", "fullPeriods"] as const) if (s[k] !== undefined) out[k] = s[k];
  if (s.numberLook) out.numberLook = s.numberLook;
  if (s.rows !== undefined) out.rows = s.rows;
  if (s.thenNowScale) out.thenNowScale = s.thenNowScale;
  if (s.heatmapPeriod) out.heatmapPeriod = s.heatmapPeriod;
  // An empty list is a choice of its own (no period Comparisons), so it is kept.
  if (s.compare) out.compare = s.compare;
  // Written only when the target is hidden: left out means shown.
  if (s.compareTarget === false) out.compareTarget = false;
  for (const k of ["kicker", "headline", "subline", "footnote", "source"] as const) { const w = fit.words(s[k], 200); if (w) out[k] = w; }
  const callouts = (s.callouts ?? []).filter((c) => c.rule).map((c) => ({ rule: c.rule!, ...(fit.words(c.text, 200) ? { text: fit.words(c.text, 200) } : {}) }));
  if (callouts.length) out.callouts = callouts;
  if (s.panels?.length) out.panels = s.panels.map((p) => ({
    type: p.type, ...(p.slot !== undefined ? { slot: p.slot } : {}), ...(p.measure ? { measure: p.measure } : {}), ...(p.periods ? { periods: p.periods } : {}),
    ...(p.highlight === "last" || p.highlight === "projection" ? { highlight: p.highlight } : {}), ...(p.projections !== undefined ? { projections: p.projections } : {}), ...(p.sharedScale !== undefined ? { sharedScale: p.sharedScale } : {}),
    ...(p.refLine ? { refLine: { kind: p.refLine.kind, ...(p.refLine.value !== undefined ? { value: p.refLine.value } : {}), ...(fit.plain(p.refLine.label, 60) ? { label: fit.plain(p.refLine.label, 60)! } : {}) } } : {}),
    ...(p.bridge ? { bridge: { mode: p.bridge.mode } } : {}), ...(fit.words(p.title, 200) ? { title: fit.words(p.title, 200) } : {}),
    ...(p.annotations?.length ? { annotations: p.annotations.flatMap((a) => (a.anchor.type === "rule" ? [{ kind: a.kind, rule: a.anchor.rule, ...(fit.words(a.text, 200) ? { text: fit.words(a.text, 200) } : {}), ...(a.arrow !== undefined ? { arrow: a.arrow } : {}) }] : [])) } : {}),
  }));
  if (s.sectionLine) out.sectionLine = s.sectionLine;
  const said = fit.plain(s.sectionWords, 200); if (said) out.sectionWords = said;
  if (s.sectionFolded) out.sectionFolded = true;
  if (s.varianceColumns) out.varianceColumns = s.varianceColumns;
  if (s.design?.body) out.design = designKey.get(canonical(s.design.body)) ?? s.design.body;
  return Object.keys(out).length ? { settings: out } : {};
}

/** A Deck Template file in the oldest format that holds it: /3 when a text or box shape names Slots or a gap table
 * reads a Total, else /2 when it has a Slide Element or a cover. */
export function deckFile(t: Omit<DeckTemplateFile, "format">): DeckTemplateFile {
  const live = t.slides.some((s) => s.shapes.some((sh) => ((sh.shape === "text" || sh.shape === "box") && sh.slots) || (sh.shape === "element" && sh.element.kind === "gap-table" && sh.element.total !== undefined)));
  const designed = t.slides.some((s) => s.cover || s.shapes.some((sh) => sh.shape === "element"));
  return { format: live ? DECK_TEMPLATE_FORMAT_3 : designed ? DECK_TEMPLATE_FORMAT_2 : DECK_TEMPLATE_FORMAT, ...t };
}

/** Paragraphs of a shape's words, from the rich text the deck editor keeps. `live`: the words of a box that names
 * Slots, which may hold a slide's Placeholders. */
function paragraphsOf(rich: unknown, fit: TextFit, live: boolean): string[] {
  const doc = rich as { content?: { content?: { text?: string }[] }[] } | undefined;
  return (doc?.content ?? []).map((p) => (p.content ?? []).map((t) => t.text ?? "").join("")).slice(0, 20).map((t) => (live ? fit.slide(t.slice(0, 300)) : fit.saved(t, 300) ?? "")).filter((t, i, all) => t || i < all.length - 1);
}

const COLORS = ["black", "grey", "light-violet", "violet", "blue", "light-blue", "yellow", "orange", "green", "light-green", "light-red", "red", "white"];
const GEOS = ["rectangle", "ellipse", "oval", "triangle", "diamond", "hexagon", "star"];
const clamp = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));

/** A slide's shape as a Deck Template file keeps it: widgets, words and simple boxes; anything else stays behind. */
export function slideShapeOf(sh: SlideShape, designKey: ReadonlyMap<string, string>, fit: TextFit = PACK_FIT): DeckTemplateFile["slides"][number]["shapes"] {
  const p = sh.props as Record<string, unknown>;
  const x = clamp(sh.x, 0, 1279), y = clamp(sh.y, 0, 719);
  const color = COLORS.includes(String(p.color)) ? { color: p.color as "black" } : {};
  const element = sh.widget?.settings.element;
  if (sh.type === "ziffr-widget" && sh.widget && p.template === "slide") {
    // An element with a Slot still to pick stays behind: a file that holds it would be refused when read.
    if (!element || sh.widget.metricSlots.length < elementSlots(element).min) return [];
    // Words a file may not hold (an address, markup) are cut to nothing rather than keeping the whole slide out.
    return [{ shape: "element", slots: sh.widget.metricSlots, x, y, w: clamp(p.w, 4, 1280 - x), h: clamp(p.h, 4, 720 - y), element: mapElementWords(element, fit.slide) }];
  }
  if (sh.type === "ziffr-widget" && sh.widget && (TEMPLATE_VIEWS as readonly string[]).includes(String(p.template))) {
    return [{ shape: "widget", view: p.template as "line", slots: sh.widget.metricSlots, ...titleOf(sh.widget.title, fit), x, y, w: clamp(p.w, 40, 1280 - x), h: clamp(p.h, 40, 720 - y), ...settingsOf(sh.widget.settings, designKey, fit) }];
  }
  const slots = sh.textSlots ? { slots: sh.textSlots } : {};
  if (sh.type === "text") {
    const text = paragraphsOf(p.richText, fit, Boolean(sh.textSlots));
    if (!text.length) return [];
    return [{ shape: "text", x, y, w: clamp(p.w, 20, 1280 - x), ...slots, text, ...(["s", "m", "l", "xl"].includes(String(p.size)) ? { size: p.size as "m" } : {}), ...(typeof p.scale === "number" ? { scale: Math.min(4, Math.max(0.25, p.scale)) } : {}), ...(["start", "middle", "end"].includes(String(p.textAlign)) ? { align: p.textAlign as "start" } : {}), ...color }];
  }
  if (sh.type === "geo") {
    const text = paragraphsOf(p.richText, fit, Boolean(sh.textSlots));
    return [{ shape: "box", x, y, w: clamp(p.w, 4, 1280 - x), h: clamp(p.h, 4, 720 - y), geo: (GEOS.includes(String(p.geo)) ? p.geo : "rectangle") as "rectangle", ...(["none", "semi", "solid"].includes(String(p.fill)) ? { fill: p.fill as "none" } : {}), ...color, ...(text.length ? { text, ...slots } : {}) }];
  }
  return [];
}
