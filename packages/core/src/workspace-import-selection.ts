// What the person ticked when importing a Workspace Export (GLOSSARY: Workspace Export, Import), the mirror of the export's
// selection: which Metrics, dashboards, decks, Workflows, Themes and people of the file go into the new Workspace. A record of
// the file has no id of its own that a browser could know, so a tick names the record's place in the file: its number among
// the records of its kind (1, 2, 3, ...), in the order the report lists them.
// Security: both the file and the selection are untrusted. The selection is checked here for shape and size only; it can
// only narrow what the file holds (an absent kind means all of it, an empty list none; a number past the file's end names
// nothing). The file is checked by the reader as always; this file never widens what the import brings in.
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";

/** The kinds of record a person can tick. */
export const IMPORT_KINDS = ["metrics", "dashboards", "decks", "workflows", "themes", "people"] as const;
/** One kind of record. */
export type ImportKind = (typeof IMPORT_KINDS)[number];
/** The ticked records, by their number among the records of their kind; a kind that is absent means every one of that kind. */
export type ImportSelection = Partial<Record<ImportKind, number[]>>;

/** The most records of one kind that can be ticked one by one (the report lists no more; past it the whole kind goes in). */
export const IMPORT_SELECTION_MAX = 10_000;
/** The most characters of the selection as it travels in a request header. */
export const IMPORT_SELECTION_HEADER_MAX = 8_000;
/** The most bits one kind's list may carry: 10 000 records, plus room, so its bytes stay small. */
const MAX_BITS = 10 * 1024;

/** A selection that is not the shape described above. */
export class ImportSelectionProblem extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportSelectionProblem";
  }
}

/** Checks the shape of a selection and returns it clean (each list without repeats); undefined stays undefined (everything). */
export function cleanImportSelection(input: unknown): ImportSelection | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== "object" || Array.isArray(input)) throw new ImportSelectionProblem("The selection must be an object.");
  for (const key of Object.keys(input)) if (!(IMPORT_KINDS as readonly string[]).includes(key)) throw new ImportSelectionProblem(`The selection has no "${key.slice(0, 40)}".`);
  const out: ImportSelection = {};
  for (const kind of IMPORT_KINDS) {
    const list = (input as Record<string, unknown>)[kind];
    if (list === undefined) continue;
    if (!Array.isArray(list)) throw new ImportSelectionProblem(`The selection's ${kind} must be a list.`);
    if (list.length > IMPORT_SELECTION_MAX) throw new ImportSelectionProblem(`The selection's ${kind} has more than ${IMPORT_SELECTION_MAX} entries.`);
    const seen = new Set<number>();
    for (const n of list) {
      if (typeof n !== "number" || !Number.isSafeInteger(n) || n <= 0 || n > MAX_BITS) throw new ImportSelectionProblem(`The selection's ${kind} may hold only positive whole numbers.`);
      seen.add(n);
    }
    out[kind] = [...seen];
  }
  return out;
}

/** A list of numbers as a base64url bit set (number n is bit n-1), the form a long list travels in a header: 10 000 numbers take under 1 400 characters. */
export function encodeOrdinals(numbers: number[]): string {
  const max = numbers.reduce((m, n) => Math.max(m, n), 0);
  const bytes = new Uint8Array(Math.ceil(max / 8));
  for (const n of numbers) bytes[(n - 1) >> 3]! |= 1 << ((n - 1) & 7);
  // btoa, not Buffer: this runs in the browser too, whose Buffer has no base64url.
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The numbers of a bit set made by `encodeOrdinals`; anything that is not one is refused. */
export function decodeOrdinals(text: string): number[] {
  if (text.length > Math.ceil((MAX_BITS / 8) * 4 / 3) + 4 || !/^[A-Za-z0-9_-]*$/.test(text)) throw new ImportSelectionProblem("The selection is not readable.");
  const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const out: number[] = [];
  for (let i = 0; i < bytes.length * 8; i++) if (bytes[i >> 3]! & (1 << (i & 7))) out.push(i + 1);
  return out;
}

/** Reads the selection from a request header: JSON of kind to bit set. Missing or empty text means everything. */
export function parseImportSelectionHeader(text: string | null | undefined): ImportSelection | undefined {
  if (text === undefined || text === null || text === "") return undefined;
  if (text.length > IMPORT_SELECTION_HEADER_MAX) throw new ImportSelectionProblem("The selection is too long.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ImportSelectionProblem("The selection is not readable.");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new ImportSelectionProblem("The selection must be an object.");
  const lists: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v !== "string") throw new ImportSelectionProblem(`The selection's ${k.slice(0, 40)} must be text.`);
    lists[k] = (IMPORT_KINDS as readonly string[]).includes(k) ? decodeOrdinals(v) : v;
  }
  return cleanImportSelection(lists);
}

// ---------------------------------------------------------------------------------------------------------------------
// What the file holds, by name, and what a selection makes of it.

/** One record of the file as the chooser lists it. `n` is its number among the records of its kind. */
export type ContentItem = { n: number; name: string; /** A Metric's first Tag. */ group?: string | null; /** A Metric's value count in the file. */ values?: number; /** The start of the newest period a Metric has a value for. */ lastPeriod?: string | null; /** For a dashboard, deck or Workflow: the numbers of the Metrics it uses. */ uses?: number[]; /** A person's role. */ role?: string };
/** Every record of the file the person can tick, by kind; `listed` is false for a kind with more records than the report lists. */
export type ImportContents = Record<ImportKind, ContentItem[]> & { listed: Record<ImportKind, boolean> };

/** What the report keeps of each record to decide what a selection leaves out: labels, references, never values. */
export type ImportIndex = {
  metrics: { n: number; label: string; key: string; name: string; group: string | null; values: number; lastPeriod: string | null; formulaKeys: string[] }[];
  /** Metric labels that are Totals, by the Total's own label, with the labels of the Metrics it adds. */
  totals: Map<string, string[]>;
  /** Kinds whose records' Metric lists were too long to keep: those kinds, and the Metrics, can only come in whole. */
  cut: { dashboards: boolean; decks: boolean; workflows: boolean };
  dashboards: { n: number; label: string; name: string; uses: string[] }[];
  decks: { n: number; label: string; name: string; uses: string[]; theme?: string }[];
  workflows: { n: number; label: string; name: string; uses: string[] }[];
  themes: { n: number; label: string; name: string }[];
  people: { n: number; label: string; name: string; role: string }[];
};

/** An empty index. */
export const emptyIndex = (): ImportIndex => ({ metrics: [], totals: new Map(), cut: { dashboards: false, decks: false, workflows: false }, dashboards: [], decks: [], workflows: [], themes: [], people: [] });

/** A record the selection leaves out, by name and why, in words for the person. */
export type LeftOutRecord = { kind: "Metric" | "dashboard" | "deck" | "Workflow" | "Theme" | "person"; name: string; why: string; /** True when the person unticked it; false when it had to go because of something they unticked. */ byYou: boolean };

/** What a selection makes of a file: the labels that do not go in, and the words for each. */
export type ImportNarrowing = {
  dropped: { metric: Set<string>; dashboard: Set<string>; deck: Set<string>; workflow: Set<string>; theme: Set<string>; person: Set<string> };
  leftOut: LeftOutRecord[];
  chosen: { metrics: number; dashboards: number; decks: number; workflows: number; themes: number; people: number };
};

const listOf = (names: string[], max = 3): string => (names.length <= max ? names.join(", ") : `${names.slice(0, max).join(", ")} and ${names.length - max} more`);

/** Works out what stays out of the import for a selection. Whatever the person unticked stays out, and so does whatever cannot stand without it
 * (a formula, a Total, a dashboard, a deck or a Workflow whose Metric is out), each named with the reason, so the new Workspace is whole. */
export function planImport(index: ImportIndex, selection: ImportSelection): ImportNarrowing {
  // With a Metric list cut short nothing can say which dashboard needs a Metric, so a selection of Metrics (or of a cut kind) is not honoured: that part comes in whole.
  const whole = (kind: ImportKind): boolean => (kind === "metrics" && (index.cut.dashboards || index.cut.decks || index.cut.workflows)) || (kind === "dashboards" || kind === "decks" || kind === "workflows" ? index.cut[kind] : false);
  const picked = new Map<ImportKind, Set<number>>();
  for (const k of IMPORT_KINDS) if (selection[k] !== undefined && !whole(k)) picked.set(k, new Set(selection[k]));
  const takes = (kind: ImportKind, n: number): boolean => picked.get(kind)?.has(n) ?? true;
  const dropped: ImportNarrowing["dropped"] = { metric: new Set(), dashboard: new Set(), deck: new Set(), workflow: new Set(), theme: new Set(), person: new Set() };
  const leftOut: LeftOutRecord[] = [];
  const byLabel = new Map(index.metrics.map((m) => [m.label, m] as const));
  const byKey = new Map(index.metrics.map((m) => [m.key, m] as const));
  for (const m of index.metrics) if (!takes("metrics", m.n)) { dropped.metric.add(m.label); leftOut.push({ kind: "Metric", name: m.name, why: "you unticked it", byYou: true }); }
  // A formula or a Total whose Metric is out cannot be computed: it goes too, and so on down the chain.
  for (let changed = true; changed; ) {
    changed = false;
    for (const m of index.metrics) {
      if (dropped.metric.has(m.label)) continue;
      const needs = [...m.formulaKeys.map((k) => byKey.get(k)).filter((x) => x !== undefined), ...(index.totals.get(m.label) ?? []).map((l) => byLabel.get(l)).filter((x) => x !== undefined)];
      const out = needs.filter((x) => dropped.metric.has(x!.label)).map((x) => x!.name);
      if (!out.length) continue;
      dropped.metric.add(m.label);
      leftOut.push({ kind: "Metric", name: m.name, why: `it is worked out from ${listOf(out)}, which you left out`, byYou: false });
      changed = true;
    }
  }
  const outOf = (uses: string[]) => uses.filter((l) => dropped.metric.has(l)).map((l) => byLabel.get(l)?.name ?? l);
  for (const d of index.dashboards) {
    if (!takes("dashboards", d.n)) { dropped.dashboard.add(d.label); leftOut.push({ kind: "dashboard", name: d.name, why: "you unticked it", byYou: true }); continue; }
    const out = outOf(d.uses);
    if (out.length) { dropped.dashboard.add(d.label); leftOut.push({ kind: "dashboard", name: d.name, why: `it shows ${listOf(out)}, which you left out`, byYou: false }); }
  }
  for (const d of index.decks) {
    if (!takes("decks", d.n)) { dropped.deck.add(d.label); leftOut.push({ kind: "deck", name: d.name, why: "you unticked it", byYou: true }); continue; }
    const out = outOf(d.uses);
    if (out.length) { dropped.deck.add(d.label); leftOut.push({ kind: "deck", name: d.name, why: `it shows ${listOf(out)}, which you left out`, byYou: false }); }
  }
  for (const w of index.workflows) {
    if (!takes("workflows", w.n)) { dropped.workflow.add(w.label); leftOut.push({ kind: "Workflow", name: w.name, why: "you unticked it", byYou: true }); continue; }
    const out = outOf(w.uses);
    if (out.length) { dropped.workflow.add(w.label); leftOut.push({ kind: "Workflow", name: w.name, why: `it asks for ${listOf(out)}, which you left out`, byYou: false }); }
  }
  for (const t of index.themes) if (!takes("themes", t.n)) { dropped.theme.add(t.label); leftOut.push({ kind: "Theme", name: t.name, why: "you unticked it; a deck that started with it starts with the standard Theme", byYou: true }); }
  for (const p of index.people) if (!takes("people", p.n)) { dropped.person.add(p.label); leftOut.push({ kind: "person", name: p.name, why: "you unticked them: they are not invited, and what was shared with them or theirs to submit is not carried over", byYou: true }); }
  const kept = (all: { label: string }[], gone: Set<string>) => all.filter((x) => !gone.has(x.label)).length;
  return {
    dropped,
    leftOut,
    chosen: { metrics: kept(index.metrics, dropped.metric), dashboards: kept(index.dashboards, dropped.dashboard), decks: kept(index.decks, dropped.deck), workflows: kept(index.workflows, dropped.workflow), themes: kept(index.themes, dropped.theme), people: kept(index.people, dropped.person) },
  };
}

/** The records of a file with what the plan leaves out taken away, and every reference to it, so the rest is whole. Returns null when the record itself goes. */
export function narrowRecord(r: WorkspaceExportRecord, plan: ImportNarrowing): WorkspaceExportRecord | null {
  const d = plan.dropped;
  switch (r.kind) {
    case "theme": return d.theme.has(r.id) ? null : r;
    case "person": return d.person.has(r.id) ? null : r;
    case "metric": {
      if (d.metric.has(r.id)) return null;
      const { owner, ...rest } = r;
      const out: typeof r = { ...rest, ...(owner !== undefined && !d.person.has(owner) ? { owner } : {}) };
      if (r.submitters) out.submitters = r.submitters.filter((p) => !d.person.has(p));
      return out;
    }
    case "total": return d.metric.has(r.metric) ? null : r;
    case "dashboard": return d.dashboard.has(r.id) ? null : r;
    case "deck": return d.deck.has(r.id) ? null : r.theme !== undefined && d.theme.has(r.theme) ? withoutTheme(r) : r;
    case "workflow": return d.workflow.has(r.id) ? null : r;
    case "share": {
      const of = r.of.kind === "metric" ? d.metric : r.of.kind === "dashboard" ? d.dashboard : d.deck;
      return of.has(r.of.id) || (r.with.kind === "person" && d.person.has(r.with.id)) ? null : r;
    }
    case "target": case "projection": case "value": case "note": case "lock": case "approval": case "decision": case "thread":
      return d.metric.has(r.metric) ? null : r;
    case "alert": return d.metric.has(r.metric) || d.person.has(r.person) ? null : r;
    case "retention": return r.metric !== undefined && d.metric.has(r.metric) ? null : r;
    case "standin": return d.metric.has(r.metric) ? null : r;
    case "snapshot": return d.dashboard.has(r.dashboard) ? null : r;
    case "contact": return { ...r, submits: r.submits.filter((m) => !d.metric.has(m)) };
    default: return r;
  }
}

/** The records of a file as a plan narrows them; a record that goes is not passed on, the line numbers of the rest stay the file's own. */
export async function* narrowRecords<T extends { record: WorkspaceExportRecord; line: number }>(source: AsyncIterable<T>, plan: ImportNarrowing): AsyncGenerator<T> {
  for await (const item of source) {
    const record = narrowRecord(item.record, plan);
    if (record) yield { ...item, record };
  }
}

/** A deck record without its Theme reference, for a Theme that is not imported. */
function withoutTheme<T extends { theme?: string }>(r: T): Omit<T, "theme"> {
  const out = { ...r };
  delete out.theme;
  return out;
}
