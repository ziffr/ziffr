// The team's Templates for programs and assistants (spec 0142; GLOSSARY: Dashboard Template, Widget Template, Deck
// Template, Workflow Template, Access Key): read one as its template file and write one from such a file, so it moves
// from one Ziffr to another. A file holds no ids, names no Metric and no person. A Guest's key gets nothing; a write
// needs the right to create, and changes only the key creator's own template of the same kind and name, as on the screens.
import { questionsOfDesign } from "./analyses-design";
import { assertRecipesAllowed } from "./analyses-save";
import { assertCan, assertScope, creatorOf, Forbidden, Refused, type Actor, type KeyActor, type Scope } from "./actor";
import { audit, auditedAsActor } from "./audit-log";
import { dashboardTemplateFromFile } from "./dashboard-template-file";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { deckTemplateFromFile } from "./deck-template-file";
import type { Problem } from "./json-check";
import { OFFERS_STAY_MESSAGE, offeredIdsOf, offeredMark, packSafeTemplates } from "./template-offered";
import { deckFile, settingsOf, slideShapeOf, titleOf, widgetFile } from "./pack-export";
import { deleteTemplate, names, renameTemplate, store } from "./templates";
import { plain } from "./theme-file";
import { withVersionNote } from "./versions";
import { listViewDesigns } from "./view-designs";
import { checkViewDesignValue } from "./view-design";
import { widgetTemplateFromFile } from "./widget-template-file";
import { workflowTemplateFromFile } from "./workflow-template-file";
import { TEMPLATE_VIEWS } from "@ziffr/pack/kinds";
import { checkDashboardTemplateFileValue, type DashboardTemplateFile } from "@ziffr/pack/dashboard-template-file";
import { checkDeckTemplateFileValue } from "@ziffr/pack/deck-template-file";
import { checkDescribedDeckTemplateFileValue, DECK_TEMPLATE_FORMAT_4, isDescribedDeckTemplate } from "@ziffr/pack/described-deck-template";
import { checkWidgetTemplateFileValue } from "@ziffr/pack/widget-template-file";
import { checkWorkflowTemplateFileValue, type WorkflowTemplateFile } from "@ziffr/pack/workflow-template-file";
import type { DashboardTemplateBody, DeckTemplateBody, Slot, TemplateId, WidgetSettings, WorkflowTemplateBody } from "./types";

/** The kinds of Template a file moves. */
export type TemplateFileKind = "dashboard" | "widget" | "deck" | "workflow";

/** One team Template as a list names it. */
export type ApiTemplateFileEntry = { id: number; kind: TemplateFileKind; name: string; description: string; mine: boolean };

/** One Template with its file; `leftOut` says what the file could not carry. */
export type ApiTemplateFile = { id: number; kind: TemplateFileKind; name: string; file: Record<string, unknown>; leftOut: string[] };

/** What a write did. */
export type TemplateWritten = { id: number; kind: TemplateFileKind; name: string; created: boolean };

type Row = { id: number; owner_id: string; kind: TemplateFileKind; name: string; description: string; view: string; slots: Slot[]; body: unknown; w: number; h: number };
const COLUMNS = "id, owner_id, kind, name, description, view, slots, body, w, h";

/** Workflow Templates go with the Workflow scopes, the others with the dashboard ones. */
const FAMILIES = {
  dashboards: { kinds: ["dashboard", "widget", "deck"], read: "dashboards:read", write: "dashboards:write" },
  workflows: { kinds: ["workflow"], read: "metrics:read", write: "workflows:write" },
} as const satisfies Record<string, { kinds: TemplateFileKind[]; read: Scope; write: Scope }>;

/** Which endpoint is asked: the screens' Templates, or the Workflow Templates. */
export type TemplateFamily = keyof typeof FAMILIES;

/** A Guest creates nothing, so sees no team Template. */
function reader(actor: KeyActor, family: TemplateFamily): Actor {
  assertScope(actor, FAMILIES[family].read);
  const creator = creatorOf(actor);
  if (creator.role === "guest") throw new Forbidden();
  return creator;
}

/** The team's Templates of one family. */
export async function listTemplateFilesWithKey(actor: KeyActor, family: TemplateFamily): Promise<ApiTemplateFileEntry[]> {
  const creator = reader(actor, family);
  const { data } = await db().from("team_templates").select("id, owner_id, kind, name, description, body").eq("workspace_id", creator.workspaceId).in("kind", [...FAMILIES[family].kinds]).order("kind").order("name");
  return (await packSafeTemplates(creator, (data ?? []) as Row[])).map((r) => ({ id: Number(r.id), kind: r.kind, name: r.name, description: r.description, mine: r.owner_id === creator.personId }));
}

const slotsOf = (slots: Slot[]) => slots.map((s, i) => ({ label: plain(s.label, 60) || `Metric ${i + 1}`, ...(s.multiple ? { multiple: true } : {}) }));
const problemText = (p: Problem[]) => p.slice(0, 5).map((x) => `${x.path ? `${x.path}: ` : ""}${x.message}`).join(" ");

/** A stored row as its file, checked as any file is: the same conversion a Starter Kit export uses. */
function fileOf(r: Row): { file: Record<string, unknown>; leftOut: string[] } {
  const leftOut: string[] = [];
  const description = plain(r.description, 300);
  const head = { name: plain(r.name, 80) ?? "", ...(description ? { description } : {}) };
  const none = new Map<string, string>();
  let file: Record<string, unknown>;
  let res: { ok: boolean; problems?: Problem[] };
  if (r.kind === "dashboard") {
    const body = r.body as DashboardTemplateBody;
    const widgets = body.widgets.filter((w) => (TEMPLATE_VIEWS as readonly string[]).includes(w.view));
    if (widgets.length < body.widgets.length) leftOut.push("Some widgets of a kind a file cannot hold.");
    if (body.fontSet) leftOut.push("Its Fonts.");
    file = { format: "ziffr.dashboard-template/1", ...head, slots: slotsOf(r.slots), widgets: widgets.map((w) => ({ view: w.view as DashboardTemplateFile["widgets"][number]["view"], slots: w.metricSlots, ...titleOf(w.title), x: w.x, y: w.y, w: w.w, h: w.h, ...settingsOf(w.settings, none) })) };
    res = checkDashboardTemplateFileValue(file);
  } else if (r.kind === "widget") {
    const body = r.body as { metricSlots: number[]; settings: WidgetSettings; title?: string | null };
    file = widgetFile(head, slotsOf(r.slots), { metricSlots: body.metricSlots, settings: body.settings, title: body.title ?? null, view: r.view as TemplateId, w: r.w, h: r.h }, none) as unknown as Record<string, unknown>;
    res = checkWidgetTemplateFileValue(file);
  } else if (r.kind === "deck") {
    const body = r.body as DeckTemplateBody;
    if (body.themeId) leftOut.push("Its Theme: move the Theme on its own, and pick it where the deck is made.");
    if (body.fontSet) leftOut.push("Its Fonts.");
    if (body.made) {
      const { theme: _theme, description: _description, ...made } = body.made; // eslint-disable-line @typescript-eslint/no-unused-vars
      file = { ...made, ...head, slots: slotsOf(r.slots) };
      res = checkDescribedDeckTemplateFileValue(file);
    } else {
      const slides = body.slides.map((s) => ({ ...(s.cover ? { cover: true } : {}), shapes: s.shapes.flatMap((sh) => slideShapeOf(sh, none)) }));
      if (slides.some((s, i) => s.shapes.length < body.slides[i].shapes.length)) leftOut.push("Pictures, drawings and other shapes a template file cannot hold.");
      file = deckFile({ ...head, slots: slotsOf(r.slots), slides }) as unknown as Record<string, unknown>;
      res = checkDeckTemplateFileValue(file);
    }
  } else {
    const b = r.body as WorkflowTemplateBody;
    file = { format: "ziffr.workflow-template/1", ...head, dueWorkingDays: b.dueWorkingDays, steps: b.steps.map((s) => (s.type === "approve" ? { type: "approve", approvers: s.approvers, ...(s.values ? { values: s.values } : {}), ...(s.nobodyElse ? { nobodyElse: s.nobodyElse } : {}) } : s)) } satisfies WorkflowTemplateFile;
    res = checkWorkflowTemplateFileValue(file);
  }
  if (!res.ok) throw new Refused(`This Template cannot be written as a file. ${problemText(res.problems ?? [])}`);
  return { file, leftOut };
}

/** One team Template as its file. */
export async function getTemplateFileWithKey(actor: KeyActor, family: TemplateFamily, id: number): Promise<ApiTemplateFile | null> {
  const creator = reader(actor, family);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const { data } = await db().from("team_templates").select(COLUMNS).eq("id", id).eq("workspace_id", creator.workspaceId).in("kind", [...FAMILIES[family].kinds]).maybeSingle();
  if (!data) return null;
  const row = data as Row;
  // The gate every Pack and export path asks: an Offer switched off since the save keeps the template inside.
  if (!(await packSafeTemplates(creator, [row])).length) throw new Refused(OFFERS_STAY_MESSAGE);
  return { id: Number(row.id), kind: row.kind, name: row.name, ...fileOf(row) };
}

/** A file outside a Starter Kit may name none of one's entries: no View Design or Theme by key, no suggested Metric. */
function assertNoReferences(value: unknown, key = "", depth = 0): void {
  if (depth > 40) throw new Refused("The file is nested too deeply.");
  // A described deck's own "design" (depth 1) is its Deck Design, a word of the format, not a reference.
  if (key === "suggests" || (((key === "design" && depth > 1) || key === "theme") && typeof value === "string")) throw new Refused(`A template file on its own may not hold “${key}”: write a View Design out, and leave Themes and Catalog entries to a Starter Kit.`);
  if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) assertNoReferences(v, Array.isArray(value) ? "" : k, depth + 1);
}

const MAX_FILE_BYTES = 256 * 1024;

/** A View Design as one comparable text, whatever the order of its keys; null when it is none. */
function designText(design: unknown): string | null {
  const { $schema: _s, ...body } = (design ?? {}) as Record<string, unknown>; // eslint-disable-line @typescript-eslint/no-unused-vars
  const res = checkViewDesignValue(body);
  if (!res.ok) return null;
  return JSON.stringify(res.design, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));
}

/** Every View Design written out under a "design" key, in a file or in a stored body (which keeps it as {id, body}, and
 * a slide's widget keeps its settings as text). */
function designsIn(value: unknown, stored: boolean, out: unknown[] = [], depth = 0): unknown[] {
  if (!value || typeof value !== "object" || depth > 40) return out;
  for (const [k, v] of Object.entries(value)) {
    if (k === "design" && v && typeof v === "object") out.push(stored ? ((v as { body?: unknown }).body ?? v) : v);
    else if (stored && k === "settings" && typeof v === "string") {
      try { designsIn(JSON.parse(v), stored, out, depth + 1); } catch { /* not settings: holds no design */ }
    } else designsIn(v, stored, out, depth + 1);
  }
  return out;
}

/** A template file may only repeat a View Design the Workspace has, or one the replaced Template held. A new one is
 * adding a design to what people here draw with, so it needs what adding one needs: an Owner or Admin, the scope
 * workspace:write, and the plan's Recipes when it carries an Analysis Recipe. Answers whether one is new. */
async function assertDesignsAllowed(actor: KeyActor, creator: Actor, file: unknown, old: unknown): Promise<boolean> {
  const sent = designsIn(file, false);
  if (!sent.length) return false;
  const known = new Set([...(await listViewDesigns(creator)).map((d) => designText(d.body)), ...designsIn(old, true).map(designText)]);
  const added = sent.filter((d) => { const text = designText(d); return text === null || !known.has(text); });
  if (!added.length) return false;
  if (creator.role !== "owner" && creator.role !== "admin") throw new Forbidden("Only Owners and Admins bring a new View Design in with a template file. Use one of the Workspace's View Designs.");
  assertScope(actor, "workspace:write");
  if (added.some((d) => (d as { analysis?: unknown }).analysis)) await assertRecipesAllowed(creator);
  // A design that does not pass its checks asks nothing here: the file is refused for it below.
  const asked = added.flatMap((d) => { const res = checkViewDesignValue(d); return res.ok ? questionsOfDesign(res.design) : []; });
  await (await import("./analyses-gate")).assertQuestionsAllowed(creator, asked);
  return true;
}

/** The file checked by its format, and the row it makes. */
function rowOf(raw: unknown): { kind: TemplateFileKind; name: string; description: string; view: string; slots: Slot[]; body: DashboardTemplateBody | DeckTemplateBody | WorkflowTemplateBody | Record<string, unknown>; w: number; h: number } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Refused("A template file is a JSON object.");
  if (new TextEncoder().encode(JSON.stringify(raw)).length > MAX_FILE_BYTES) throw new Refused("The template file is too large.");
  assertNoReferences(raw);
  const format = String((raw as { format?: unknown }).format ?? "");
  const pass = <T,>(res: { ok: true; value: T } | { ok: false; problems: Problem[] }): T => {
    if (!res.ok) throw new Refused(problemText(res.problems));
    return res.value;
  };
  if (format.startsWith("ziffr.dashboard-template/")) {
    const t = pass(checkDashboardTemplateFileValue(raw));
    return { kind: "dashboard", name: t.name, description: t.description ?? "", view: "dashboard", ...dashboardTemplateFromFile(t), w: 0, h: 0 };
  }
  if (format.startsWith("ziffr.widget-template/")) {
    const t = pass(checkWidgetTemplateFileValue(raw));
    const stored = widgetTemplateFromFile(t);
    if (!stored) throw new Refused("This widget cannot be kept as a Template.");
    return { kind: "widget", name: t.name, description: t.description ?? "", ...stored };
  }
  if (format === DECK_TEMPLATE_FORMAT_4) {
    const t = pass(checkDescribedDeckTemplateFileValue(raw));
    return { kind: "deck", name: t.name, description: t.description ?? "", view: "deck", slots: t.slots.map((s) => ({ label: s.label, multiple: s.multiple ?? false })), body: { slides: [], themeId: null, made: t }, w: 0, h: 0 };
  }
  if (format.startsWith("ziffr.deck-template/")) {
    const t = pass(checkDeckTemplateFileValue(raw));
    if (isDescribedDeckTemplate(t)) throw new Refused("The format of this deck file is not readable here.");
    return { kind: "deck", name: t.name, description: t.description ?? "", view: "deck", slots: t.slots.map((s) => ({ label: s.label, multiple: s.multiple ?? false })), body: deckTemplateFromFile(t), w: 0, h: 0 };
  }
  if (format.startsWith("ziffr.workflow-template/")) {
    const t = pass(checkWorkflowTemplateFileValue(raw));
    return { kind: "workflow", name: t.name, description: t.description ?? "", view: "workflow", slots: [], body: workflowTemplateFromFile(t), w: 0, h: 0 };
  }
  throw new Refused("The file's “format” is none of ziffr.dashboard-template, ziffr.widget-template, ziffr.deck-template or ziffr.workflow-template.");
}

/** Adds a Template from its file, or changes the key creator's own of the same kind and name; its earlier state stays
 * in its Version history. Another person's Template is never changed. */
export async function saveTemplateFileWithKey(actor: KeyActor, family: TemplateFamily, file: unknown): Promise<TemplateWritten> {
  const { write, kinds } = FAMILIES[family];
  assertScope(actor, write);
  const creator = creatorOf(actor);
  assertCan(creator, "create");
  refuseInDemo(creator);
  const row = rowOf(file);
  if (!(kinds as readonly string[]).includes(row.kind)) throw new Refused(family === "workflows" ? "Send this file to the dashboard, widget and deck Templates." : "Send a Workflow Template to the Workflow Templates.");
  const { data } = await db().from("team_templates").select(COLUMNS).eq("workspace_id", creator.workspaceId).eq("kind", row.kind).eq("owner_id", creator.personId);
  const same = ((data ?? []) as Row[]).filter((r) => r.name.trim().toLowerCase() === row.name.trim().slice(0, 80).toLowerCase());
  if (same.length > 1) throw new Refused("Two of your Templates of this kind have this name. Rename one in Ziffr first.");
  const old = same[0];
  const newDesign = await assertDesignsAllowed(actor, creator, file, old?.body);
  // The file carries no examples, Theme or Fonts: those of the Template it replaces are kept.
  const slots = row.slots.map((s, i) => (old?.slots[i]?.label === s.label && old.slots[i].exampleIds ? { ...s, exampleIds: old.slots[i].exampleIds } : s));
  const kept = old && (row.kind === "deck" || row.kind === "dashboard") ? (old.body as { themeId?: number | null; fontSet?: string }) : undefined;
  const body = { ...(row.body as Record<string, unknown>), ...(kept?.themeId ? { themeId: kept.themeId } : {}), ...(kept?.fontSet ? { fontSet: kept.fontSet } : {}), ...offeredMark(offeredIdsOf(old?.body) ?? []) };
  return auditedAsActor(actor, () => withVersionNote("Changed through the API", async () => {
    const named = names(creator, row.name, row.description, "Untitled template");
    const id = await store(creator, row.kind, old ? Number(old.id) : null, { ...named, view: row.view, slots, body, w: row.w, h: row.h, updated_at: new Date().toISOString() });
    await audit(creator, { kind: old ? "template.changed" : "template.added", object: { type: "template", id, name: named.name } });
    if (newDesign) await audit(creator, { kind: "template.design_added", object: { type: "template", id, name: named.name } });
    return { id, kind: row.kind, name: named.name, created: !old };
  }));
}

/** The key creator's own team Template of this family, by id. Another person's is refused, as one that does not exist. */
async function ownRow(actor: KeyActor, family: TemplateFamily, id: number) {
  const { write, kinds } = FAMILIES[family];
  assertScope(actor, write);
  const creator = creatorOf(actor);
  if (creator.role === "guest") throw new Forbidden();
  refuseInDemo(creator);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Forbidden();
  const { data } = await db().from("team_templates").select("id, kind, name, description").eq("id", id).eq("workspace_id", creator.workspaceId).eq("owner_id", creator.personId).in("kind", [...kinds]).maybeSingle();
  if (!data) throw new Forbidden();
  return { creator, row: data as Pick<Row, "id" | "kind" | "name" | "description"> };
}

/** Renames the key creator's own Template or changes its description; what is left out stays. */
export async function renameTemplateWithKey(actor: KeyActor, family: TemplateFamily, id: number, patch: { name?: string; description?: string }): Promise<TemplateWritten> {
  const { creator, row } = await ownRow(actor, family, id);
  if (patch.name === undefined && patch.description === undefined) throw new Refused("Send a new name, a description or both.");
  if (patch.name !== undefined && !patch.name.trim()) throw new Refused("A Template needs a name.");
  const named = names(creator, patch.name ?? row.name, patch.description ?? row.description, "Untitled template");
  return auditedAsActor(actor, () => withVersionNote("Changed through the API", async () => {
    await renameTemplate(creator, Number(row.id), named.name, named.description);
    await audit(creator, { kind: "template.changed", object: { type: "template", id: Number(row.id), name: named.name } });
    return { id: Number(row.id), kind: row.kind, name: named.name, created: false };
  }));
}

/** Deletes the key creator's own Template. What was made from it stays. */
export async function deleteTemplateWithKey(actor: KeyActor, family: TemplateFamily, id: number): Promise<void> {
  const { creator, row } = await ownRow(actor, family, id);
  await auditedAsActor(actor, async () => {
    await deleteTemplate(creator, Number(row.id));
    await audit(creator, { kind: "template.deleted", object: { type: "template", id: Number(row.id), name: row.name } });
  });
}
