// What's in a Pack Draft (spec 0073, ticket 3; GLOSSARY: Pack Draft, Pack): the first step of making a Pack. A person
// picks dashboards, decks, Workflows, widgets, Themes, saved App Looks and Metrics of their Workspace, each is copied into the draft as the Pack
// file writes it (no team template is saved on the way), the Metrics they need come along, and one item can be taken
// again from where it came. Every function takes the Actor first.
// Visibility: what is offered and what is copied needs the sight Export as Pack asks for. A dashboard: one the person
// may change, with every Metric on it seen. A deck: their own, with every Metric on it seen. A Workflow or Theme: one
// of the Workspace (anyone who may create reads them), never the words of a Checklist Item they may not read. A Metric:
// one they see. A widget or a saved Widget Template: see pack-draft-widgets.ts. The templates are built here from what is stored, never from what a browser sends; a browser sends ids.
// A draft keeps no value and no person, and its creator alone reads it (pack-drafts.ts).
import { PACK_HIERARCHY_LIMITS } from "@ziffr/pack/pack-hierarchies";
import { PACK_FORMAT, PACK_FORMAT_2 } from "@ziffr/pack/pack";
import { isDescribedDeckTemplate } from "@ziffr/pack/described-deck-template";
import { createHash } from "node:crypto";
import { Forbidden, Refused, type Actor } from "./actor";
import { visibleDashboards } from "./access";
import { canonical } from "./api-submissions";
import { db } from "./db";
import { checkPack, PACK_LIMITS, type Pack } from "./pack";
import { assertMayHaveDrafts, checkedDraftDocument, createPackDraft, offeredKept, readPackDraft, replacePackDraft, type PackDraft, type PackDraftOffered, type PackDraftSources } from "./pack-drafts";
import { draftWidgetOptions, draftWidgetRow, savedWidgetTemplates } from "./pack-draft-widgets";
import { gatherPack, exportHierarchyOptions, holdToContent, seenMetrics, type ExportResult, type PackTemplateRow } from "./pack-export";
import { holdsRating } from "./rating-widget-kinds";
import { NOT_IN_DASHBOARD_TEMPLATES } from "./team-templates";
import { dashboardAsTemplate, deckAsTemplate, workflowAsTemplate } from "./templates";
import type { Metric } from "./types";
import { widgetMetricIds } from "./widget-metrics";
import { TEMPLATES } from "./widget-templates";

/** The one sentence a new draft holds until its creator writes one, because a Pack needs one. It is nobody's words: step
 * 2 shows the field empty and a draft that still has it is not published. */
export const PACK_DRAFT_SUMMARY = "A Starter Kit made with Ziffr.";
/** The author a new draft names until its creator types one. A Pack needs one, and Ziffr never takes it from the
 * account: a person without a name is called by their sign-in address, and the author is listed for everyone. */
export const PACK_DRAFT_NO_AUTHOR = "Unnamed";
/** The kinds of thing step 1 picks. */
export const PACK_DRAFT_KINDS = ["dashboards", "decks", "workflows", "widgets", "savedWidgets", "themes", "looks", "metrics"] as const;
/** One of the kinds of thing step 1 picks. */
export type PackDraftKind = (typeof PACK_DRAFT_KINDS)[number];
/** What the person picked, by kind, as ids of their Workspace's things. */
export type PackDraftPick = Partial<Record<PackDraftKind, number[]>> & { /** Hierarchies, by id. */ hierarchies?: string[] };
/** A thing that may be taken into a Pack Draft: its name and no more. */
export type PackDraftOption = { id: number; name: string; detail: string };
/** What may be taken, by kind. */
export type PackDraftOptions = Record<PackDraftKind, PackDraftOption[]> & { /** Hierarchies, listed only where the person may use them; their ids are text. */ hierarchies: { id: string; name: string; detail: string }[] };
/** What a save did: the names of what was picked and went in, of the Metrics that came along, and what stayed out. */
export type PackDraftTaken = { id: string; added: string[]; cameAlong: string[]; leftOut: ExportResult["leftOut"] };
/** An item of a draft; `from` names the Workspace thing it was copied from (“dashboard:12”), if it can be taken again. */
/** One item of a draft as its page lists it; `detail` tells a widget apart from another of the same name. */
export type PackDraftItem = { key: string; kind: string; name: string; detail: string | null; from: string | null };
/** One thing that taking an item again changes. Null: not there. */
export type PackDraftChange = { what: string; before: string | null; after: string | null };
/** What taking an item again changes. `stamp` goes back with the save, so only what was shown is saved. */
export type PackDraftRetake = { name: string; changes: PackDraftChange[]; moreChanges: number; cameAlong: string[]; leftOut: ExportResult["leftOut"]; stamp: string };

/** How a kind is named in `taken_from`, the list of a Pack's contents it goes to, and the field of an entry that holds
 * its document. */
const KIND = {
  dashboards: { source: "dashboard", list: "dashboards", field: "template", one: "Dashboard", may: "A Starter Kit takes a dashboard you may change, when you see every Metric on it." },
  decks: { source: "deck", list: "decks", field: "template", one: "Deck", may: "A Starter Kit takes a deck of your own, when you see every Metric on it." },
  workflows: { source: "workflow", list: "workflows", field: "template", one: "Workflow", may: "It is not a Workflow of this Workspace." },
  widgets: { source: "widget", list: "widgets", field: "template", one: "Widget", may: "A Starter Kit takes a widget from a dashboard you may change, when you see every Metric on the widget." },
  savedWidgets: { source: "saved-widget", list: "widgets", field: "template", one: "Widget Template", may: "A Starter Kit takes a Widget Template your team saved, when you see every Metric it was made with." },
  themes: { source: "theme", list: "themes", field: "theme", one: "Theme", may: "It is not a Theme of this Workspace." },
  looks: { source: "look", list: "looks", field: "look", one: "App Look", may: "It is not a saved App Look of this Workspace." },
  metrics: { source: "metric", list: "metrics", field: "metric", one: "Metric", may: "You do not see it." },
} as const;

type Entry = { key: string } & Record<string, unknown>;
/** A draft's document as the Pack it is, read loosely so that what a form does not know stays. */
export type Doc = Omit<Pack, "contents"> & { contents: Record<string, Entry[] | undefined> };

const byName = (a: PackDraftOption, b: PackDraftOption) => a.name.localeCompare(b.name) || a.id - b.id;

/** What the actor may take into a Pack Draft: names only, of exactly what taking would accept (a deck's Metrics are
 * checked when it is taken). */
export async function packDraftOptions(actor: Actor): Promise<PackDraftOptions> {
  assertMayHaveDrafts(actor);
  const ws = actor.workspaceId;
  const [seen, dashboards, decks, workflows, themes, looks] = await Promise.all([
    seenMetrics(actor),
    visibleDashboards(ws, actor.personId),
    db().from("decks").select("id, name").eq("workspace_id", ws).eq("owner_id", actor.personId).is("archived_at", null),
    db().from("workflows").select("id, name").eq("workspace_id", ws),
    db().from("themes").select("id, name").eq("workspace_id", ws),
    db().from("app_looks").select("num, name").eq("workspace_id", ws).order("name"),
  ]);
  for (const r of [decks, workflows, themes, looks]) if (r.error) throw r.error;
  const editable = dashboards.filter((d) => !d.archived_at && (d.role === "owner" || d.role === "editor") && (d as { kind?: string }).kind !== "story");
  const widgets = editable.length ? await db().from("widgets").select("id, dashboard_id, template, metric_ids, settings, title").order("id").eq("workspace_id", ws).in("dashboard_id", editable.map((d) => d.id)) : { data: [], error: null };
  if (widgets.error) throw widgets.error;
  // A dashboard showing a Metric the person does not see is not offered (a widget of Ratings too, Goal tile or Goals overview: it is told as left out, with its title).
  const hidden = new Set((widgets.data ?? []).filter((w) => (!NOT_IN_DASHBOARD_TEMPLATES.includes(w.template) || holdsRating(w.template)) && widgetMetricIds(w.metric_ids ?? [], w.settings).some((id) => !seen.has(id))).map((w) => Number(w.dashboard_id)));
  const named = (rows: { id: unknown; name: unknown }[] | null) => (rows ?? []).map((r) => ({ id: Number(r.id), name: String(r.name), detail: "" })).sort(byName);
  return {
    dashboards: named(editable.filter((d) => !hidden.has(d.id))),
    decks: named(decks.data),
    workflows: named(workflows.data),
    widgets: (await draftWidgetOptions(actor, editable.map((d) => ({ id: d.id, name: String(d.name) })), widgets.data ?? [], seen)).sort(byName),
    savedWidgets: named(await savedWidgetTemplates(actor, seen)),
    themes: named(themes.data),
    looks: (looks.data ?? []).map((r) => ({ id: Number(r.num), name: String(r.name), detail: "" })),
    metrics: [...seen.values()].map((m) => ({ id: m.id, name: m.name, detail: m.total ? "Total" : m.formula ? "Derived Metric" : `by ${m.period}` })).sort(byName),
    hierarchies: (await exportHierarchyOptions(actor)).map((h) => ({ id: h.id, name: h.name, detail: `${h.items} Item${h.items === 1 ? "" : "s"}` })),
  };
}

/** A pick as a browser sent it: known kinds, whole positive ids, each once, no more than a Pack holds of one kind. */
function checkedPick(pick: unknown): Record<PackDraftKind, number[]> & { hierarchies: string[] } {
  const given = (pick && typeof pick === "object" ? pick : {}) as Record<string, unknown>;
  const out = Object.fromEntries(PACK_DRAFT_KINDS.map((k) => {
    const list = given[k] ?? [];
    if (!Array.isArray(list) || list.length > PACK_LIMITS.perKind || !list.every((id) => Number.isSafeInteger(id) && id > 0)) {
      throw new Refused(`Pick at most ${PACK_LIMITS.perKind} things of one kind.`);
    }
    return [k, [...new Set(list as number[])]];
  })) as Record<PackDraftKind, number[]>;
  const trees = given.hierarchies ?? [];
  if (!Array.isArray(trees) || trees.length > PACK_HIERARCHY_LIMITS.hierarchies || !trees.every((id) => typeof id === "string" && id.length <= 64)) {
    throw new Refused(`Pick at most ${PACK_HIERARCHY_LIMITS.hierarchies} Hierarchies.`);
  }
  if (!PACK_DRAFT_KINDS.some((k) => out[k].length) && !(trees as string[]).length) throw new Refused("Pick at least one thing for the Starter Kit.");
  return { ...out, hierarchies: [...new Set(trees as string[])] };
}

/** A draft's document read as the Pack it is; `so` says what cannot be done when it does not pass the checks. */
export function parsed(draft: PackDraft, so = "nothing can be taken into it"): Doc {
  const checked = checkPack(draft.document);
  if (!checked.ok) {
    const [p] = checked.problems;
    throw new Refused(`This draft does not pass the checks of a Starter Kit, so ${so}. ${p.path ? `${p.path}: ` : ""}${p.message}`);
  }
  // The text itself, not what the check answers: what a form does not know stays exactly as it was.
  return JSON.parse(draft.document.replace(/^﻿/, "")) as Doc;
}

/** The sources of the draft's items that are still in its document, as source to key; `without` is left aside. */
function heldIn(doc: Doc, takenFrom: PackDraftSources, without?: string): Map<string, string> {
  const held = new Map<string, string>();
  for (const k of PACK_DRAFT_KINDS) for (const { key } of doc.contents[KIND[k].list] ?? []) {
    const from = takenFrom[key];
    if (key !== without && typeof from === "string" && from.startsWith(`${KIND[k].source}:`)) held.set(from, key);
  }
  return held;
}

const allEntries = (doc: Doc) => Object.values(doc.contents).flatMap((x) => x ?? []);

/** What a template cannot keep of the thing it is made from, said as left out. */
function notKept(name: string, whys: string[], leftOut: ExportResult["leftOut"]) {
  for (const why of whys) leftOut.push({ name, why });
}

/** Copies the picked things into Pack entries: each checked for the actor's sight and built as Export as Pack writes it,
 * with the Metrics it needs. Nothing is stored. */
async function take(actor: Actor, head: { id: string; name: string; version: string; summary: string; author: string; license: string; logo?: string }, doc: Doc | null, held: Map<string, string>, pick: Record<PackDraftKind, number[]> & { hierarchies?: string[] }, preferred: Map<string, string>, without?: string) {
  const options = await packDraftOptions(actor);
  const seen = await seenMetrics(actor);
  const leftOut: ExportResult["leftOut"] = [];
  /** The picked ids of one kind that may be taken and are not in the Pack already. */
  const wanted = (k: PackDraftKind) => pick[k].filter((id) => {
    const name = options[k].find((o) => o.id === id)?.name;
    if (name === undefined) { leftOut.push({ name: `${KIND[k].one} ${id}`, why: KIND[k].may }); return false; }
    if (held.has(`${KIND[k].source}:${id}`)) { leftOut.push({ name, why: "It is in the Starter Kit already. Use Take it again to copy it anew." }); return false; }
    return true;
  });

  const templates: PackTemplateRow[] = [];
  /** The Offers each template taken here was made from, by its source (“dashboard:12”): kept in the draft's record on the server, never in the file. */
  const offeredBy = new Map<string, number[]>();
  const shapesOfDeck = new Map<number, { name: string; shapes: number }>();
  const needed = new Set<number>();
  const push = (row: Omit<PackTemplateRow, "pack_key">) => {
    templates.push({ ...row, pack_key: preferred.get(`${row.source ?? row.kind}:${row.id}`) ?? null });
    for (const s of row.slots) for (const m of s.exampleIds ?? []) if (seen.has(m)) needed.add(m);
  };
  const add = (kind: PackTemplateRow["kind"], id: number, name: string, slots: PackTemplateRow["slots"], body: unknown) => push({ id, kind, name, description: "", slots, body });
  /** One thing built: a refusal of this one thing leaves it out and says why; anything else fails the whole save. */
  const build = async (k: PackDraftKind, id: number, make: () => Promise<void>) => {
    try {
      await make();
    } catch (e) {
      if (!(e instanceof Forbidden || e instanceof Refused)) throw e;
      leftOut.push({ name: options[k].find((o) => o.id === id)!.name, why: e instanceof Refused ? e.message : KIND[k].may });
    }
  };
  for (const id of wanted("dashboards")) await build("dashboards", id, async () => {
    const t = await dashboardAsTemplate(actor, id, [], { forPack: true });
    add("dashboard", id, t.name, t.slots, t.body);
    offeredBy.set(`dashboard:${id}`, t.offered);
    notKept(t.name, [...t.leftOut.map((w) => `Left out: ${w}.`), ...t.notices], leftOut);
  });
  for (const id of wanted("decks")) await build("decks", id, async () => {
    const t = await deckAsTemplate(actor, { deckId: id, forPack: true });
    add("deck", id, t.name, t.slots, t.body);
    offeredBy.set(`deck:${id}`, t.offered);
    shapesOfDeck.set(id, { name: t.name, shapes: t.shapes });
    notKept(t.name, t.notices, leftOut);
  });
  for (const id of wanted("workflows")) await build("workflows", id, async () => {
    const t = await workflowAsTemplate(actor, id);
    add("workflow", id, t.name, [], t.body);
    const steps = t.config.steps ?? [];
    notKept(t.name, [
      ...(steps.some((s) => s.type === "approve") ? ["Who approves stays out: only how many people."] : []),
      ...(steps.some((s) => s.type === "tell") ? ["Tell steps name people, so they stay out."] : []),
      ...(t.body.steps.filter((s) => s.type === "checklist").length < steps.filter((s) => s.type === "checklist").length ? ["A Checklist Item that only some people may read stays out."] : []),
    ], leftOut);
  });

  for (const k of ["widgets", "savedWidgets"] as const) for (const id of wanted(k)) await build(k, id, async () => {
    const t = await draftWidgetRow(actor, KIND[k].source, id, seen);
    push(t.row);
    offeredBy.set(`${KIND[k].source}:${id}`, t.offered);
    notKept(t.row.name, t.notices, leftOut);
  });

  // The Metrics: those picked and those the templates show, then whatever a formula among them is computed from.
  const picked = wanted("metrics");
  const bySlug = new Map<string, Metric>([...seen.values()].map((m) => [m.slug, m]));
  const inputs = (m: Metric) => (m.formula ? [...m.formula.matchAll(/\{([a-z0-9-]+)\}/g)].map((x) => x[1]) : []);
  const isHeld = (id: number) => held.has(`metric:${id}`);
  const metricIds = new Set([...picked, ...needed].filter((id) => !isHeld(id)));
  // A Set is walked over what is added to it on the way, so inputs of inputs come too.
  for (const id of metricIds) for (const slug of inputs(seen.get(id)!)) {
    const input = bySlug.get(slug);
    if (input && !isHeld(input.id)) metricIds.add(input.id);
  }
  // What a Pack cannot hold goes first, and with it whatever is computed from it: a template then suggests neither.
  const out = (id: number, why: string) => { leftOut.push({ name: seen.get(id)!.name, why }); metricIds.delete(id); };
  for (let again = true; again;) {
    again = false;
    for (const id of metricIds) {
      const missing = inputs(seen.get(id)!).some((slug) => { const i = bySlug.get(slug); return !i || (!isHeld(i.id) && !metricIds.has(i.id)); });
      if (missing) { out(id, "It is computed from Metrics that cannot go into the Starter Kit."); again = true; }
    }
  }
  const count = (doc?.contents.metrics?.filter((m) => m.key !== without).length ?? 0) + metricIds.size;
  if (count > PACK_LIMITS.perKind) throw new Refused(`A Starter Kit holds at most ${PACK_LIMITS.perKind} Metrics, and this would make ${count}. Pick fewer things.`);

  const others = doc ? allEntries(doc).filter((x) => x.key !== without) : [];
  const made = await gatherPack(actor, { ...head, ...(head.logo ? { logo: { data: head.logo } } : { logo: undefined }) }, {
    metrics: [...metricIds], themes: wanted("themes"), looks: wanted("looks"),
    dashboards: templates.filter((t) => t.kind === "dashboard").map((t) => t.id),
    decks: templates.filter((t) => t.kind === "deck").map((t) => t.id),
    workflows: templates.filter((t) => t.kind === "workflow").map((t) => t.id),
    hierarchies: pick.hierarchies ?? [],
  }, {}, {
    templates, held, preferred,
    taken: others.map((x) => x.key),
    designs: new Map((doc?.contents.views ?? []).map((v) => [canonical(v.design), v.key])),
  });
  leftOut.push(...made.leftOut);
  const sources: PackDraftSources = Object.fromEntries([...made.picked, ...made.sources]);
  // A deck keeps its Theme only when the Theme is in the Pack.
  for (const t of templates) {
    const themeId = t.kind === "deck" ? Number((t.body as { themeId?: unknown }).themeId) : 0;
    if (themeId && !held.has(`theme:${themeId}`) && !Object.values(sources).includes(`theme:${themeId}`)) {
      leftOut.push({ name: String(t.name), why: "Its Theme is not in the Starter Kit. Add the Theme, then use Take it again on this deck." });
    }
  }
  // A template keeps widgets, words and simple boxes: say so when a deck had more.
  for (const [id, deck] of shapesOfDeck) {
    const entry = made.pack.contents.decks?.find((d) => sources[d.key] === `deck:${id}`);
    if (entry && !isDescribedDeckTemplate(entry.template) && entry.template.slides.reduce((n, s) => n + s.shapes.length, 0) < deck.shapes) leftOut.push({ name: deck.name, why: "Pictures, drawings and other shapes a template cannot hold stay out." });
  }
  const contents = made.pack.contents as Doc["contents"];
  const offered: PackDraftOffered = Object.fromEntries(Object.entries(sources).flatMap(([key, from]) => (offeredBy.get(String(from))?.length ? [[key, offeredBy.get(String(from))!]] : [])));
  const nameOf = (k: PackDraftKind, e: Entry) => String((k === "looks" ? e : (e[KIND[k].field] as { name?: unknown })).name ?? e.key);
  // A widget without a title is named by its Metric, so the list of what went in says which names are widgets.
  const said = (k: PackDraftKind, e: Entry) => (KIND[k].list === "widgets" ? `${nameOf(k, e)} (widget)` : nameOf(k, e));
  const added: string[] = [];
  const cameAlong: string[] = [];
  for (const k of PACK_DRAFT_KINDS) for (const e of contents[KIND[k].list] ?? []) {
    const [from, id] = String(sources[e.key]).split(":");
    if (from === KIND[k].source) (pick[k].includes(Number(id)) ? added : cameAlong).push(said(k, e));
  }
  // One of a name the draft holds already stays as it is, as every held thing does.
  const names = new Set((doc?.hierarchies ?? []).map((h) => h.name));
  const hierarchies = (made.pack.hierarchies ?? []).filter((h) => {
    if (names.has(h.name)) leftOut.push({ name: h.name, why: "It is in the Starter Kit already. Remove it first to take it anew." });
    return !names.has(h.name);
  });
  added.push(...hierarchies.map((h) => h.name));
  return { pack: made.pack, contents, repeats: made.pack.repeats ?? [], hierarchies, sources, offered, added, cameAlong, leftOut };
}

/** Adds what a take brings beside the contents: the Repeats its Totals run over, and its Hierarchies under free keys. */
function mergeBeside(doc: Doc, t: { repeats: NonNullable<Doc["repeats"]>; hierarchies: NonNullable<Doc["hierarchies"]> }) {
  const repeats = t.repeats.filter((r) => !doc.repeats?.some((x) => x.key === r.key));
  if (repeats.length) doc.repeats = [...(doc.repeats ?? []), ...repeats];
  if (repeats.length && doc.format === PACK_FORMAT) doc.format = PACK_FORMAT_2;
  if (!t.hierarchies.length) return;
  const used = new Set([...allEntries(doc).map((e) => e.key), ...(doc.hierarchies ?? []).map((h) => h.key)]);
  let n = 0;
  const free = () => { let key: string; do key = `hierarchy-${++n}`; while (used.has(key)); used.add(key); return key; };
  doc.hierarchies = [...(doc.hierarchies ?? []), ...t.hierarchies.map((h) => ({ ...h, key: free() }))];
}

const nothing = (leftOut: ExportResult["leftOut"]) => new Refused(`Nothing could go into the Starter Kit, so nothing was saved. ${leftOut.slice(0, 5).map((l) => `${l.name}: ${l.why}`).join(" ")}`.trim());
/** A Pack's document as a draft keeps it. */
export const written = (doc: unknown) => `${JSON.stringify(doc, null, 2)}\n`;

/** An id's second part made from a Pack's name. */
export const slugOf = (name: string) => {
  const s = name.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/, "");
  return s || "pack";
};

/** Makes a Pack Draft of the actor's own from things of their Workspace. They give a name and no more: until they have
 * a publisher handle the id is `unpublished/<name>` and the version 1.0.0. Nothing about the person goes in: the author
 * stays unfilled until they type one. */
export async function createPackDraftFromWorkspace(actor: Actor, input: { name: string; pick: PackDraftPick }): Promise<PackDraftTaken> {
  assertMayHaveDrafts(actor);
  const name = typeof input?.name === "string" ? input.name.replace(/\s+/g, " ").trim() : "";
  if (!name || name.length > PACK_LIMITS.name) throw new Refused(`Give your Starter Kit a name of at most ${PACK_LIMITS.name} characters.`);
  const pick = checkedPick(input.pick);
  const head = { id: `unpublished/${slugOf(name)}`, name, version: "1.0.0", summary: PACK_DRAFT_SUMMARY, author: PACK_DRAFT_NO_AUTHOR, license: "CC-BY-4.0" };
  const t = await take(actor, head, null, new Map(), pick, new Map());
  if (!Object.keys(t.contents).length && !t.hierarchies.length) throw nothing(t.leftOut);
  const { id } = await createPackDraft(actor, written(t.pack), t.sources, undefined, t.offered);
  return { id, added: t.added, cameAlong: t.cameAlong, leftOut: t.leftOut };
}

const headOf = (doc: Doc) => ({ id: doc.id, name: doc.name, version: doc.version, summary: doc.summary, author: doc.author.name, license: doc.license, logo: doc.logo });

/** Takes more things of the Workspace into one of the actor's drafts. What it holds already stays exactly as it is. */
export async function addToPackDraft(actor: Actor, draftId: string, pick: PackDraftPick): Promise<PackDraftTaken> {
  const draft = await readPackDraft(actor, draftId);
  const checked = checkedPick(pick);
  const doc = parsed(draft);
  const held = heldIn(doc, draft.takenFrom);
  const t = await take(actor, headOf(doc), doc, held, checked, new Map());
  if (!Object.keys(t.contents).length && !t.hierarchies.length) throw nothing(t.leftOut);
  for (const [kind, entries] of Object.entries(t.contents)) doc.contents[kind] = [...(doc.contents[kind] ?? []), ...entries!];
  mergeBeside(doc, t);
  holdToContent(doc);
  const keys = new Set(allEntries(doc).map((e) => e.key));
  const takenFrom = Object.fromEntries(Object.entries({ ...draft.takenFrom, ...t.sources }).filter(([key]) => keys.has(key)));
  const offered = offeredKept({ ...draft.offered, ...t.offered }, keys);
  await replacePackDraft(actor, draft.id, written(doc), { takenFrom, offered, ifUpdatedAt: draft.updatedAt });
  return { id: draft.id, added: t.added, cameAlong: t.cameAlong, leftOut: t.leftOut };
}

/** What the View a widget is drawn with is called: a built-in View's label, or the name of the Pack's View Design. */
function viewName(e: Entry, views: Entry[] = []): string {
  const widget = (e.template as { widget?: { view?: unknown; settings?: { design?: unknown } } } | undefined)?.widget;
  const view = String(widget?.view ?? "");
  if (view !== "design") return Object.hasOwn(TEMPLATES, view) ? TEMPLATES[view as keyof typeof TEMPLATES].label : view;
  const design = views.find((v) => v.key === widget?.settings?.design)?.design as { name?: unknown } | undefined;
  return String(design?.name ?? "View Design");
}

/** The items of one of the actor's own drafts, by name, with where each came from if it can be taken again. */
export async function packDraftItems(actor: Actor, draftId: string): Promise<{ id: string; name: string; items: PackDraftItem[] }> {
  const draft = await readPackDraft(actor, draftId);
  const doc = parsed(draft);
  const from = new Map([...heldIn(doc, draft.takenFrom)].map(([source, key]) => [key, source]));
  const items = Object.entries(doc.contents).flatMap(([kind, entries]) => (entries ?? []).map((e) => {
    const body = (e.metric ?? e.template ?? e.theme ?? e.design ?? e.recipe ?? (kind === "looks" ? e : undefined)) as { name?: unknown } | undefined;
    const detail = kind === "widgets" ? viewName(e, doc.contents.views) : null;
    return { key: e.key, kind, name: String(body?.name ?? e.key), detail, from: from.get(e.key) ?? null };
  }));
  // Widgets that still look alike are numbered in the order the draft holds them.
  const alike = new Map<string, typeof items>();
  for (const i of items) if (i.kind === "widgets") {
    const looks = JSON.stringify([i.name, i.detail]);
    alike.set(looks, [...(alike.get(looks) ?? []), i]);
  }
  for (const same of alike.values()) if (same.length > 1) same.forEach((i, n) => (i.detail = `${i.detail}, ${n + 1} of ${same.length}`));
  items.push(...(doc.hierarchies ?? []).map((h) => ({ key: h.key, kind: "hierarchies", name: h.name, detail: null, from: null })));
  return { id: draft.id, name: doc.name, items };
}

/** The words for one place in an item's document: “Widget 2, title”. */
function placeOf(path: (string | number)[]): string {
  const ONE: Record<string, string> = { widgets: "widget", slots: "metric slot", slides: "slide", shapes: "shape", steps: "step", tags: "tag", text: "line", callouts: "callout", panels: "panel" };
  const words: string[] = [];
  for (let i = 0; i < path.length; i++) {
    const part = String(path[i]);
    if (typeof path[i + 1] === "number") words.push(`${ONE[part] ?? part} ${Number(path[++i]) + 1}`);
    else words.push(part.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`));
  }
  const s = words.join(", ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Every single value of a document, by its place. */
function leaves(value: unknown, path: (string | number)[], into: Map<string, { path: (string | number)[]; text: string }>) {
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) leaves(v, [...path, Array.isArray(value) ? Number(k) : k], into);
    return into;
  }
  const text = String(value);
  return into.set(JSON.stringify(path), { path, text: text.length > 120 ? `${text.slice(0, 119)}…` : text });
}

/** Most changes listed one by one. */
const MAX_CHANGES = 40;

function changesBetween(before: unknown, after: unknown): { changes: PackDraftChange[]; moreChanges: number } {
  const a = leaves(before, [], new Map()), b = leaves(after, [], new Map());
  const all = [...new Set([...a.keys(), ...b.keys()])].flatMap((k) => {
    const was = a.get(k), is = b.get(k);
    const path = (was ?? is)!.path;
    // The format's version is the file's business, not a change a person looks for.
    if (was?.text === is?.text || path[0] === "format") return [];
    return [{ what: placeOf(path), before: was?.text ?? null, after: is?.text ?? null }];
  });
  return { changes: all.slice(0, MAX_CHANGES), moreChanges: Math.max(0, all.length - MAX_CHANGES) };
}

/** The draft with one item copied anew from the thing it came from, held to every check of a Pack; nothing is stored. */
async function retaken(actor: Actor, draftId: string, key: string) {
  const draft = await readPackDraft(actor, draftId);
  const doc = parsed(draft);
  const source = typeof key === "string" && Object.hasOwn(draft.takenFrom, key) ? String(draft.takenFrom[key]) : "";
  const kind = PACK_DRAFT_KINDS.find((k) => source.startsWith(`${KIND[k].source}:`) && doc.contents[KIND[k].list]?.some((e) => e.key === key));
  const id = kind ? Number(source.slice(KIND[kind].source.length + 1)) : 0;
  if (!kind || !Number.isSafeInteger(id) || id <= 0) throw new Refused("This item was not taken from this Workspace, so it cannot be taken again.");
  const held = heldIn(doc, draft.takenFrom, key);
  const pick = checkedPick({ [kind]: [id] });
  const t = await take(actor, headOf(doc), doc, held, pick, new Map([[source, key]]), key);
  const { field, list: name } = KIND[kind];
  const fresh = t.contents[name]?.find((e) => e.key === key);
  if (!fresh) throw new Refused(`It cannot be taken again, so nothing was changed. ${t.leftOut.slice(0, 5).map((l) => `${l.name}: ${l.why}`).join(" ")}`.trim());
  // Taking one item again brings the Repeat a Total runs over; Hierarchies are not items taken again.
  mergeBeside(doc, { repeats: t.repeats, hierarchies: [] });
  const list = doc.contents[name]!;
  const at = list.findIndex((e) => e.key === key);
  const before = list[at][field] as Record<string, unknown>;
  const next = fresh[field] as Record<string, unknown>;
  // A template made from the Workspace has no description: one written for the Pack stays.
  const after = field === "template" && next.description === undefined && before.description !== undefined ? { ...next, description: before.description } : next;
  // Only the item's document: what the Pack says around it (a Position, a Repeat, where a number comes from) stays.
  list[at] = { ...list[at], [field]: after };
  const others = Object.entries(t.contents).flatMap(([k, entries]) => entries!.filter((e) => e.key !== key).map((e) => [k, e] as const));
  for (const [k, e] of others) doc.contents[k] = [...(doc.contents[k] ?? []), e];
  holdToContent(doc);
  const keys = new Set(allEntries(doc).map((e) => e.key));
  const takenFrom = Object.fromEntries(Object.entries({ ...draft.takenFrom, ...t.sources }).filter(([k]) => keys.has(k)));
  // The item now holds what was copied anew, so its record is made anew too; every other item keeps its own.
  const offered = offeredKept({ ...Object.fromEntries(Object.entries(draft.offered).filter(([k]) => k !== key)), ...t.offered }, keys);
  const text = written(doc);
  checkedDraftDocument(text);
  const result: PackDraftRetake = {
    name: String(after.name ?? key),
    ...changesBetween(before, after),
    cameAlong: others.map(([, e]) => String(((e.metric ?? e.template ?? e.theme) as { name?: unknown }).name ?? e.key)),
    // About this item and what comes with it.
    leftOut: t.leftOut,
    stamp: createHash("sha256").update(draft.document).update("\0").update(text).digest("hex"),
  };
  return { draft, text, takenFrom, offered, result };
}

/** What taking one item of the actor's draft again would change. Refused, with why, when the Pack would no longer pass
 * its checks; nothing is stored either way. */
export async function previewPackDraftRetake(actor: Actor, draftId: string, key: string): Promise<PackDraftRetake> {
  return (await retaken(actor, draftId, key)).result;
}

/** Takes one item of the actor's draft again from the thing it came from, replacing that item and nothing else. The
 * `stamp` of the preview comes back: when the draft or the thing changed since, nothing is saved. */
export async function retakePackDraftItem(actor: Actor, draftId: string, key: string, stamp: string): Promise<PackDraftRetake> {
  const { draft, text, takenFrom, offered, result } = await retaken(actor, draftId, key);
  if (stamp !== result.stamp) throw new Refused("The draft, or the thing in your Workspace, changed since you looked. Nothing was saved: look again.");
  await replacePackDraft(actor, draft.id, text, { takenFrom, offered, ifUpdatedAt: draft.updatedAt });
  return result;
}
