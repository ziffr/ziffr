// The Workspace Export format, ziffr.workspace-export/1 (GLOSSARY: Workspace Export, Pack): a whole Workspace as one
// file of JSON Lines, one record per line, so a writer can stream it and a reader can check it line by line without
// holding it. It lives beside the Pack format (MIT) because it reuses the Pack's formats for what both carry (Metric
// Descriptions, dashboard, deck and Workflow templates, Themes) and the Pack's checks for text, so one set of checks
// serves both and anyone may read or write such a file. The schema below is the one definition the checks run and
// docs/reference/workspace-export.schema.json is generated from.
// Security: a Workspace Export is an untrusted file whoever made it (AGENTS rule 4). Line length, nesting, the number
// of records of each kind and of all are capped before a record is walked; every record is held to a closed schema
// (an unknown field is refused, so no secret, key, ciphertext or Connection link can ride along); ids are labels that
// stand for rows of the file only, never database ids, and every reference must name a record already read; numbers
// are finite and bounded, dates real and in range; text follows the Pack's plain-text rules; "__proto__" and its kin
// are data (ids are held in Maps, keys are refused by pattern). Nothing here runs or queries what it reads.
import { checkSchema, MAX_PROBLEMS, parseJson, under, type Problem, type Schema } from "./json-check.js";
import { appText, APP_TEXT, itemKey, PLAIN, SAVED_WORDS, SLIDE_WORDS, WORDS } from "./file-text.js";
import { checkMetricFileValue, METRIC_FILE_FORMAT_5, METRIC_FILE_FORMAT_6, METRIC_FILE_SCHEMA, metricFileSchema2, metricFileSchema3, metricFileSchema4, metricFileSchema5, type MetricFile } from "./metric-file.js";
import { checkDashboardTemplateFileValue, DASHBOARD_TEMPLATE_LIMITS, DASHBOARD_TEMPLATE_SCHEMA, dashboardTemplateReferences, refusedOutsidePack, type DashboardTemplateFile } from "./dashboard-template-file.js";
import { checkDeckTemplateFileValue, DECK_TEMPLATE_LIMITS, DECK_TEMPLATE_SCHEMA, deckTemplateReferences, deckTemplateSchema2, deckTemplateSchema3, type DeckTemplateFile } from "./deck-template-file.js";
import { checkWorkflowTemplateFileValue, WORKFLOW_TEMPLATE_LIMITS, WORKFLOW_TEMPLATE_SCHEMA, type WorkflowTemplateFile } from "./workflow-template-file.js";
import { checkThemeFileValue, THEME_FILE_LIMITS, THEME_FILE_2_SCHEMA, THEME_FILE_3_SCHEMA, THEME_FILE_SCHEMA, type ThemeFile } from "./theme-file.js";
import { VIEW_DESIGN_SCHEMA } from "./view-design.js";
import { checkPackFormula, type FormulaEntry } from "./formula-check.js";
import { slideElementSchema } from "./slide-element.js";
import { type Period, type SourceId } from "./kinds.js";
import { readParents } from "./breakdown-parents.js";

/** The format this Ziffr writes; it reads every version in `WORKSPACE_EXPORT_FORMATS`. */
export const WORKSPACE_EXPORT_FORMAT = "ziffr.workspace-export/1";
/** The format of a file that holds a Total (a `total` record): written only then, so an older Ziffr reads every other
 * file, and says of this one which format it is. */
export const WORKSPACE_EXPORT_TOTALS_FORMAT = "ziffr.workspace-export/2";
/** The format of a file that holds an Offer record (spec 0088): written only then, so an older Ziffr reads every other file
 * and says of this one which format it is. It may hold Totals too. */
export const WORKSPACE_EXPORT_OFFERS_FORMAT = "ziffr.workspace-export/3";
/** The format of a file that holds what lives inside a Workspace besides its numbers (spec 0111 ticket 3): Value Notes, Locks, Approvals and
 * decisions, Threads, Snapshots, the exporting Owner's own Alerts, Retentions, Contacts and Stand-ins, and the asking schedule of a Workflow.
 * Written only then, so an older Ziffr reads every other file and refuses this one by its format name, in words. It may hold everything the older formats do. */
export const WORKSPACE_EXPORT_AFTER_FORMAT = "ziffr.workspace-export/4";
/** The format of a file whose Metric has more Tags, whose dashboard has more Slots, widgets or Metrics in a Slot, or whose Total adds up more
 * Metrics than `WORKSPACE_EXPORT_OLDER_LIMITS` (the content limits the earlier formats held; the export no longer judges what is readable).
 * Written only then, so an older Ziffr reads every other file and refuses this one by its format name, in words. It may hold everything the older formats do. */
export const WORKSPACE_EXPORT_ROOMY_FORMAT = "ziffr.workspace-export/5";
/** Version 6: a file that says which parts belong together across Workspaces (a `lineage` label, spec 0136). */
export const WORKSPACE_EXPORT_LINEAGE_FORMAT = "ziffr.workspace-export/6";
/** Version 7: a file that holds saved App Looks (`app_look` records, spec 0121). */
export const WORKSPACE_EXPORT_LOOKS_FORMAT = "ziffr.workspace-export/7";
/** Version 8: a file that says which of its parts a priced Starter Kit made, with that kit's trial and lock (`kit` records, spec 0006). */
export const WORKSPACE_EXPORT_KITS_FORMAT = "ziffr.workspace-export/8";
/** Version 9: a file that holds when a Metric asks for a note, when that is not "always", or the earlier words of a Value Note (spec 0064). */
export const WORKSPACE_EXPORT_NOTES_FORMAT = "ziffr.workspace-export/9";
/** Version 10: a file that says which values are left out of every number, whether a decision approved or sent back, or what the figures
 * of Totals in a Snapshot rested on. An older Ziffr refuses it by name, so it never lets such a value count. */
export const WORKSPACE_EXPORT_HELD_FORMAT = "ziffr.workspace-export/10";
/** Version 11: a file that holds Provisional values (spec 0149). An older Ziffr refuses it by name, so it never takes an
 * early number for the final one. */
export const WORKSPACE_EXPORT_PROVISIONAL_FORMAT = "ziffr.workspace-export/11";
/** Version 12: a file that says within how many days a Feed's number is expected. An older Ziffr refuses it by name. */
export const WORKSPACE_EXPORT_EXPECTED_FORMAT = "ziffr.workspace-export/12";
/** Every Workspace Export format Ziffr ever published, oldest first. */
export const WORKSPACE_EXPORT_FORMATS = [WORKSPACE_EXPORT_FORMAT, WORKSPACE_EXPORT_TOTALS_FORMAT, WORKSPACE_EXPORT_OFFERS_FORMAT, WORKSPACE_EXPORT_AFTER_FORMAT, WORKSPACE_EXPORT_ROOMY_FORMAT, WORKSPACE_EXPORT_LINEAGE_FORMAT, WORKSPACE_EXPORT_LOOKS_FORMAT, WORKSPACE_EXPORT_KITS_FORMAT, WORKSPACE_EXPORT_NOTES_FORMAT, WORKSPACE_EXPORT_HELD_FORMAT, WORKSPACE_EXPORT_PROVISIONAL_FORMAT, WORKSPACE_EXPORT_EXPECTED_FORMAT] as const;

/** The only protection a file has today: none, the file is not encrypted. */
export const WORKSPACE_EXPORT_PROTECTION_NONE = "none";

/** The records of a file, in the order they must come: a record may name only records of an earlier or the same step,
 * and a file never goes back a step. This is what lets a reader check references while it streams. */
export const WORKSPACE_EXPORT_KINDS = ["header", "group", "theme", "app_look", "person", "metric", "total", "dashboard", "deck", "workflow", "share", "kit", "offer", "target", "projection", "value", "note", "lock", "approval", "decision", "thread", "snapshot", "alert", "retention", "contact", "standin", "end"] as const;
/** One of WORKSPACE_EXPORT_KINDS. */
export type WorkspaceExportKind = (typeof WORKSPACE_EXPORT_KINDS)[number];
const STEP: Record<WorkspaceExportKind, number> = { header: 0, group: 1, theme: 1, app_look: 1, person: 2, metric: 3, total: 3, dashboard: 4, deck: 4, workflow: 4, share: 5, kit: 5, offer: 5, target: 6, projection: 6, value: 6, note: 7, lock: 7, approval: 7, decision: 7, thread: 7, snapshot: 7, alert: 7, retention: 7, contact: 7, standin: 7, end: 8 };
/** The kinds only a version 4 file holds: they come after the numbers, so a lock is written after its values. */
export const WORKSPACE_EXPORT_AFTER_KINDS = ["note", "lock", "approval", "decision", "thread", "snapshot", "alert", "retention", "contact", "standin"] as const;
/** The kinds an end record declares only where the file holds one, so a file without any is read by an older Ziffr too. */
export const WORKSPACE_EXPORT_OPTIONAL_COUNTS = ["app_look", "total", "kit", "offer", ...WORKSPACE_EXPORT_AFTER_KINDS] as const;

/** The exact limits a file is held to. The two byte limits are the reader's (an Installation setting may lower or
 * raise them); the rest belong to the format. A Workspace Limit of the destination is checked by the import, not here. */
export const WORKSPACE_EXPORT_LIMITS = {
  fileBytes: 200 * 1024 * 1024,
  textBytes: 1024 * 1024 * 1024,
  /** The longest line: a deck template of 512 KiB and its envelope. */
  lineBytes: 640 * 1024,
  depth: 20,
  records: 10_000_000,
  perKind: { group: 1_000, theme: 200, app_look: 20, person: 5_000, metric: 10_000, total: 10_000, dashboard: 2_000, deck: 2_000, workflow: 1_000, share: 100_000, kit: 100, offer: 20_000, target: 1_000_000, projection: 1_000_000, value: 8_000_000, note: 1_000_000, lock: 1_000_000, approval: 100_000, decision: 1_000_000, thread: 100_000, snapshot: 20_000, alert: 100_000, retention: 10_001, contact: 5_000, standin: 100_000 },
  /** What a record of version 4 holds at most. */
  noteText: 1000,
  threadText: 2000,
  threadMessages: 200,
  snapshotFigures: 5_000,
  /** The most entries of `rests` one figure names: the Totals one formula reads. */
  restsPerFigure: 64,
  name: 120,
  id: 64,
  email: 254,
  /** The content limits are only a safety size now (a line is at most `lineBytes`); versions 1 to 4 held the numbers of `WORKSPACE_EXPORT_OLDER_LIMITS`. */
  tags: 1_000,
  tag: 30,
  breakdown: 200,
  label: 60,
  /** The most Slots and widgets of a dashboard or deck of the app; a Dashboard Template of a Pack keeps the smaller `DASHBOARD_TEMPLATE_LIMITS`. */
  templateSlots: 100,
  templateWidgets: 400,
  slotMetrics: 1_000,
  workflowMetrics: 1_000,
  /** The most Metrics one Total adds up. */
  totalParts: 1_000,
  submitters: 100,
  groupsOfPerson: 50,
  magnitude: 1e15,
  decimals: 8,
  /** What a Metric's name, description and Calculation Note may hold in the app: its own limits, not the Pack's. */
  metricDescription: 2000,
  metricCalculationNote: 2000,
  otherNames: 10,
  otherName: 60,
  metricBytes: 32_768,
  firstYear: 1900,
  lastYear: 2200,
} as const;
const L = WORKSPACE_EXPORT_LIMITS;

/** The content limits files of versions 1 to 4 were held to; a file over one of them is version 5, so an older Ziffr refuses it by name. */
export const WORKSPACE_EXPORT_OLDER_LIMITS = { tags: 12, slots: 12, widgets: 40, slotMetrics: 50, totalParts: 50 } as const;
/** What in a record is over the limits of versions 1 to 4 (words for a message), or null: such a record makes the file version 5. */
export function exportOverOlderLimits(r: WorkspaceExportRecord): string | null {
  const O = WORKSPACE_EXPORT_OLDER_LIMITS;
  if (r.kind === "metric" && (r.tags?.length ?? 0) > O.tags) return `a Metric with more than ${O.tags} Tags`;
  if (r.kind === "total" && r.parts.length > O.totalParts) return `a Total of more than ${O.totalParts} Metrics`;
  if (r.kind === "dashboard") {
    if (r.slots.length > O.slots || (r.dashboard?.slots?.length ?? 0) > O.slots) return `a dashboard with more than ${O.slots} Slots`;
    if ((r.dashboard?.widgets?.length ?? 0) > O.widgets) return `a dashboard with more than ${O.widgets} widgets`;
    if (r.slots.some((s) => s.length > O.slotMetrics)) return `a dashboard with more than ${O.slotMetrics} Metrics in a Slot`;
  }
  // Deck Templates share the Slots of Dashboard Templates, so a deck with more Slots is as new.
  if (r.kind === "deck" && (r.slots.length > O.slots || (r.deck?.slots?.length ?? 0) > O.slots || r.slots.some((s) => s.length > O.slotMetrics))) return `a deck with more than ${O.slots} Slots`;
  return null;
}
/** Whether a header's format is `min` or a later one: the formats only add, so every later one holds what an earlier one does. */
function formatFrom(format: string | undefined, min: (typeof WORKSPACE_EXPORT_FORMATS)[number]): boolean {
  return WORKSPACE_EXPORT_FORMATS.indexOf(format as never) >= WORKSPACE_EXPORT_FORMATS.indexOf(min);
}

/** The limits the byte-level reader may be given: the two sizes an Installation setting changes. */
export type WorkspaceExportReaderLimits = { fileBytes: number; textBytes: number };

/** The kinds of record that hold things counted by `perKind`. */
type Counted = keyof typeof L.perKind;
// What an end record declares: `total` only where the file holds one, so a file without a Total reads as it always did.
type Counts = Record<Exclude<Counted, (typeof WORKSPACE_EXPORT_OPTIONAL_COUNTS)[number]>, number> & Partial<Record<(typeof WORKSPACE_EXPORT_OPTIONAL_COUNTS)[number], number>>;

// ---------------------------------------------------------------------------------------------------------------------
// The records, as TypeScript sees them.

/** What the Workspace's Owner chose that travels in version 1. */
export type WorkspaceExportSettings = { name: string; timeZone?: string; language?: string; yearStart?: number; attainmentMethod?: "ratio" | "distance"; /** The team's default Font Set, by its key. */ fontSet?: string; /** The Workspace's Stage label; left out, none. */ stage?: "build" | "test" | "live"; /** The Workspace holds what goes out; left out, it does not. Testers are people and are not carried. */ holdSending?: boolean };
/** The first line: what the file is. */
export type HeaderRecord = { kind: "header"; format: (typeof WORKSPACE_EXPORT_FORMATS)[number]; ziffr: string; exportedAt: string; protection?: string; digest?: string; workspace: WorkspaceExportSettings };
/** A Group: its name; its people name it on their own record. */
export type GroupRecord = { kind: "group"; id: string; name: string };
/** A Theme of the Workspace, as the Theme file format. */
export type ThemeRecord = { kind: "theme"; id: string; theme: ThemeFile; lineage?: string };
/** A priced Starter Kit (GLOSSARY: Locked Kit): its words, the last day of its trial, its Unlock Number and Unlock Code (checked again by an import) and which records of this file it made. */
export type KitRecord = { kind: "kit"; pack: string; name: string; price: string; priceDescription?: string; links?: { title: string; description?: string; url: string; opens: "trial" | "unlock" }[]; trialLastDay: string; unlockNumber?: string; unlockCode?: string; metrics?: string[]; dashboards?: string[]; decks?: string[]; workflows?: string[] };
/** A saved App Look (GLOSSARY: App Look); `applied` marks the one the Workspace wears, at most one. An import validates `look` again. Version 7. */
export type AppLookRecord = { kind: "app_look"; id: string; name: string; look: Record<string, unknown>; applied?: boolean };
/** A person, as an invitation: name, address, Workspace Role and Groups. Never an id, key or sign-in of the old Workspace. */
export type PersonRecord = { kind: "person"; id: string; name: string; email: string; role: "admin" | "member" | "guest"; groups?: string[] };
/** A Metric: its Description as the Metric file format, its key (how formulas name it), Other Names, Tags, owner and
 * Submitters. */
export type MetricRecord = { kind: "metric"; id: string; lineage?: string; key: string; metric: MetricFile; otherNames?: string[]; tags?: string[]; owner?: string; submitters?: string[];
  /** The Metric's Allowed range, the lowest and the highest value it can hold (spec 0107); each optional, both left out when it has none. A Derived Metric has none. */
  allowedMin?: number; allowedMax?: number;
  /** The Metric is hidden from lists (GLOSSARY: Hidden Metric; spec 0119); left out when it is not, and an older file without it means not hidden. */
  hidden?: boolean;
  /** The Metric is a Hierarchy cell (GLOSSARY: Hierarchy cell; spec 0131); left out when it is not. */
  hierarchyCell?: boolean;
  /** The Metric takes values for periods not yet begun (GLOSSARY: Forecast); left out when it does not. */
  acceptsFuture?: boolean;
  /** Within how many days after a period ends a Feed's number is expected (GLOSSARY: Expected By); left out, the default. Version 12. */
  expectedDays?: number };
/** What makes a Metric of this file a Total (GLOSSARY: Total): the Metrics of the file it adds up, each from the first
 * period it counts in and, once it has left, up to its last, and where its target comes from. `open` says its owner had
 * opened it to people who do not see every one of them; an import leaves it closed. */
export type TotalRecord = { kind: "total"; metric: string; targets: "own" | "parts"; open: boolean; parts: { metric: string; first: string; last?: string }[] };
/** A dashboard: a Dashboard Template file whose Slots are filled with these Metrics, its own Font Set and its Metric Set. */
export type DashboardRecord = { kind: "dashboard"; id: string; lineage?: string; dashboard: DashboardTemplateFile; slots: string[][]; fontSet?: string; metricSet?: string[]; /** The dashboard is archived; left out when it is not. */ archived?: boolean };
/** A deck: a Deck Template file whose Slots are filled with these Metrics, its Theme and its own Font Set. */
export type DeckRecord = { kind: "deck"; id: string; lineage?: string; deck: DeckTemplateFile; slots: string[][]; theme?: string; fontSet?: string; /** The deck is archived; left out when it is not. */ archived?: boolean };
/** A Workflow: a Workflow Template file and the Metrics it asks for. */
export type WorkflowRecord = { kind: "workflow"; id: string; lineage?: string; workflow: WorkflowTemplateFile; metrics: string[];
  /** The Workflow's own asking schedule (its Prompt rule, spec 0111): an hour of the Workspace's day and the days; left out when it runs with the Workspace's daily run. Version 4. */
  asking?: { hour: number | null; days: { kind: "every_day" } | { kind: "weekdays" } | { kind: "chosen_weekdays"; days: number[] } | { kind: "every_n_days"; n: number; from: string } | { kind: "month_day"; day: number | "last" } } };
/** A Share: a dashboard, deck or Metric shown to a Group or a person. */
export type ShareRecord = { kind: "share"; of: { kind: "dashboard" | "deck" | "metric"; id: string }; with: { kind: "group" | "person"; id: string } };
/** A Target Series entry: the Target Range of one period. */
export type TargetRecord = { kind: "target"; metric: string; period: string; min?: number; max?: number };
/** A Projection: a value for a future period. */
export type ProjectionRecord = { kind: "projection"; metric: string; period: string; value: number };
/** A value: one observation, with who submitted it as a name and its Breakdown. */
export type ValueRecord = { kind: "value"; metric: string; period: string; value: number; recordedAt?: string; source?: SourceId | "import"; submittedBy?: string; enteredBy?: string; breakdown?: { label: string; value: number; parent?: string }[]; /** A forecast: given before its period began, with no actual since. */ forecast?: boolean; /** The Value Note a forecast was given with. */ note?: string; /** A forecast outside the Allowed range that still waits for Approval. */ waitsForApproval?: boolean; /** Who approved a forecast, as a name: it can no longer be undone or withdrawn, here or after an import. */ approvedBy?: string; /** A Provisional value: an early number for a period still running, never the final one. */ provisional?: boolean; /** The day a Provisional value stands for. */ asOf?: string };
/** An Offer (GLOSSARY: Offer, Offered Metric; spec 0088) of this Workspace's Metric to another Workspace, or one made to it: who
 * and what, never a value. `made` names a Metric of this file (`metric`); `received` has no such Metric here, only its name, listed
 * only when the person sees it. `workspace` is the other Workspace's name. An import leaves Offers behind: they are made again. */
export type OfferRecord = { kind: "offer"; direction: "made" | "received"; metric?: string; name: string; workspace: string; state: "live" | "paused" | "ended"; madeAt: string; endedAt?: string; beyondMembers?: boolean };
/** A Value Note standing on one period of a Metric (GLOSSARY: Value Note): its words as they stand now, who wrote it as a name and when. Only for a Metric of the file. Its older versions stay behind. Version 4. */
export type NoteRecord = { kind: "note"; metric: string; period: string; text: string; by?: string; at: string; replaced?: boolean; history?: { text: string; by?: string; at: string }[] };
/** A Lock (GLOSSARY: Lock): the period of a Metric takes no more values. An import locks it after its values. Version 4. */
export type LockRecord = { kind: "lock"; metric: string; period: string };
/** A value waiting for an Approval (GLOSSARY: Approval): the period, who is asked as a person of the file, and the words of the task. Version 4. */
export type ApprovalRecord = { kind: "approval"; metric: string; period: string; assignee?: string; asker?: string; text: string; at: string; heldForRange?: boolean; leftOut?: boolean };
/** An Approval that was decided: the period, who decided it as a name and when. `hold` says it was a value held outside its Allowed range;
 * `outcome` whether it was approved or sent back (left out where the Workspace does not know). Version 4; `outcome` version 10. */
export type DecisionRecord = { kind: "decision"; metric: string; period: string; by?: string; at: string; hold?: boolean; outcome?: "approved" | "sent_back" };
/** A Thread (GLOSSARY: Thread): the question or task of an Action and its replies, as names and plain text. Version 4. */
export type ThreadRecord = { kind: "thread"; metric: string; period: string; text: string; by?: string; assignee?: string; status: "open" | "answered" | "closed"; at: string; messages?: { by?: string; text: string; at: string }[]; repliesLeftOut?: number };
/** A Snapshot (GLOSSARY: Snapshot) of a dashboard of the file: its period, its words and the fixed numbers it kept of the Metrics of the file. A figure that rests on Totals names, by position in `rests`, the Totals it read and
 * the Metrics each counted then. Version 4; `rests` version 10. */
export type SnapshotRecord = { kind: "snapshot"; dashboard: string; label: string; start: string; end: string; takenAt: string; shown: boolean; name?: string; intro?: string; rests?: { total: string; parts: string[] }[]; figures: { metric: string; period: string; value: number; rests?: number[] }[] };
/** One of the exporting Owner's own Alerts (GLOSSARY: Alert), never anybody else's. No Webhook travels. Version 4. */
export type AlertRecord = { kind: "alert"; metric: string; person: string; condition: "share_of_target" | "at_or_above" | "below" | "changed_more" | "missing_after_due"; level?: string; delivery: string; includeUnapproved: boolean; paused: boolean };
/** A Retention (GLOSSARY: Retention): a Metric's own, or the Workspace's default when `metric` is left out. Only a confirmed one. Version 4. */
export type RetentionRecord = { kind: "retention"; metric?: string; keepMonths: number; then: "condense" | "delete"; into?: "day" | "week" | "month" | "quarter" | "year" };
/** A Contact (GLOSSARY: Contact): name, the email address when there is one, and the Metrics they submit. No chat link and no phone number. Version 4. */
export type ContactRecord = { kind: "contact"; id: string; name: string; email?: string; submits: string[] };
/** A Stand-in (GLOSSARY: Stand-in) named for a submitter of a Metric. An import makes it an invitation switched off until both people have joined. Version 4. */
export type StandinRecord = { kind: "standin"; metric: string; submitter: string; standIn: string };
/** The last line: how many records of each kind the file holds, so a cut-off file is noticed. */
export type EndRecord = { kind: "end"; counts: Counts };
/** One line of a Workspace Export. */
export type WorkspaceExportRecord = HeaderRecord | GroupRecord | ThemeRecord | AppLookRecord | PersonRecord | MetricRecord | TotalRecord | DashboardRecord | DeckRecord | WorkflowRecord | ShareRecord | KitRecord | OfferRecord | TargetRecord | ProjectionRecord | ValueRecord | NoteRecord | LockRecord | ApprovalRecord | DecisionRecord | ThreadRecord | SnapshotRecord | AlertRecord | RetentionRecord | ContactRecord | StandinRecord | EndRecord;

// ---------------------------------------------------------------------------------------------------------------------
// The schema.


const ID = "^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$";
const id = (what: string): Schema => ({ type: "string", pattern: ID, description: `${what}: a label of up to ${L.id} letters, digits, dashes and underscores, standing for one record of this file only` });
/** How many Metrics of a dashboard's Metric Set a file holds: the number a Metric Set may hold in Ziffr. */
export const METRIC_SET_MAX = 50;

const ref = (what: string): Schema => id(`the label of ${what} of this file, listed before this record`);
const refs = (what: string, max: number, min = 0): Schema => ({ type: "array", minItems: min, maxItems: max, items: ref(what), description: `The labels of ${what}.` });
const obj = (properties: Record<string, Schema>, required: string[], description?: string): Schema => ({ type: "object", ...(description ? { description } : {}), properties, required, additionalProperties: false });
const number = (description: string): Schema => ({ type: "number", minimum: -L.magnitude, maximum: L.magnitude, description });
const PERIOD_START = { type: "string", maxLength: 10, pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$", description: "The first day of the period, as YYYY-MM-DD." } satisfies Schema;
const INSTANT = { type: "string", maxLength: 24, pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\\.[0-9]{1,3})?Z$", description: "A moment in UTC, as YYYY-MM-DDTHH:MM:SSZ." } satisfies Schema;
/** A Font Set (GLOSSARY: Font Set) by its key. Any key of this shape passes, so that a file with a set added later is
 * still read: an import keeps a key only when it lists it. */
const archivedField = (what: string): Schema => ({ type: "boolean", description: `The ${what} is archived: left out of lists and pickers, and brought back at any time. Left out when it is not. A file with this field is read by a Ziffr that knows archived dashboards and decks.` });
const fontSetKey = (whose: string): Schema => ({ type: "string", maxLength: 40, pattern: "^[a-z][a-z0-9-]{0,39}$", description: `${whose}, by its key; left out, none. An import leaves out a key it does not know. A file with this field is read by a Ziffr that knows Font Sets.` });
const record = (kind: WorkspaceExportKind, description: string, properties: Record<string, Schema>, required: string[]): Schema =>
  obj({ kind: { const: kind, description: "Which record this line is." }, ...properties }, ["kind", ...required], description);
const slots: Schema = { type: "array", minItems: 1, maxItems: L.templateSlots, items: refs("the Metrics that fill one Slot", L.slotMetrics, 1), description: "The Metrics that fill each Slot of the template, in order." };

/** A Pack format's schema with its plain-text rule swapped for the app's (`LOOSE`) wherever it stands, so a title a person
 * typed in the app, with an "@", an emoji or an address, travels; a Pack file keeps the Pack's rule. */
function loosened(schema: Schema): Schema {
  const walk = (s: Schema): Schema => {
    const out: Schema = s.pattern === PLAIN || s.pattern === WORDS || s.pattern === SAVED_WORDS || s.pattern === SLIDE_WORDS ? { ...s, pattern: APP_TEXT, description: appText(1).description } : { ...s };
    if (s.properties) out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, walk(v)]));
    if (s.items) out.items = walk(s.items);
    if (s.oneOf) out.oneOf = s.oneOf.map(walk);
    if (s.$defs) out.$defs = Object.fromEntries(Object.entries(s.$defs).map(([k, v]) => [k, walk(v)]));
    return out;
  };
  return walk(schema);
}
/** A template schema with the Slot and widget limits of the app's own dashboards and decks (`templateSlots`, `templateWidgets`),
 * so the Pack and upload readers keep the smaller `DASHBOARD_TEMPLATE_LIMITS`. Found by what the schema says of them, and
 * checked by a test that a dashboard of 30 Slots passes here and not there. */
function widened(schema: Schema): Schema {
  const old = DASHBOARD_TEMPLATE_LIMITS;
  const walk = (s: Schema): Schema => {
    const out: Schema = { ...s };
    if (s.type === "integer" && s.minimum === 0 && s.maximum === old.slots - 1 && s.description?.startsWith("A Slot of the template")) out.maximum = L.templateSlots - 1;
    if (s.type === "array" && s.maxItems === old.slots && s.items?.properties?.label) out.maxItems = L.templateSlots;
    if (s.type === "array" && s.maxItems === old.widgets && s.items?.properties?.view) out.maxItems = L.templateWidgets;
    if (s.properties) out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, walk(v)]));
    if (s.items) out.items = walk(s.items);
    if (s.oneOf) out.oneOf = s.oneOf.map(walk);
    if (s.$defs) out.$defs = Object.fromEntries(Object.entries(s.$defs).map(([k, v]) => [k, walk(v)]));
    return out;
  };
  return walk(schema);
}
const EXPORT_DASHBOARD_SCHEMA = loosened(widened(DASHBOARD_TEMPLATE_SCHEMA));
const EXPORT_DECK_SCHEMA = loosened(widened(DECK_TEMPLATE_SCHEMA));
// A Slide Element's words follow the app's text rules too, as a slide's words do.
const EXPORT_DECK_SCHEMAS = {
  v1: EXPORT_DECK_SCHEMA,
  v2: deckTemplateSchema2(slideElementSchema(appText), EXPORT_DECK_SCHEMA),
  v3: deckTemplateSchema3(slideElementSchema(appText, { totals: true }), EXPORT_DECK_SCHEMA, appText(DECK_TEMPLATE_LIMITS.words)),
};
const EXPORT_WORKFLOW_SCHEMA = loosened(WORKFLOW_TEMPLATE_SCHEMA);
const EXPORT_THEME_SCHEMAS = { v1: loosened(THEME_FILE_SCHEMA), v2: loosened(THEME_FILE_2_SCHEMA), v3: loosened(THEME_FILE_3_SCHEMA) };
/** A View Design inside a widget, with the app's text rules too: nothing the app stores may stop an export. */
const EXPORT_VIEW_SCHEMA = loosened(VIEW_DESIGN_SCHEMA);

/** The Metric document's schema in a Workspace Export: the Metric file's, with the app's text rules (a Pack is held to
 * stricter ones because it is shown to strangers; a Workspace's own Metrics are what they typed). */
const EXPORT_METRIC_SCHEMA_1: Schema = (() => {
  const props = METRIC_FILE_SCHEMA.properties!;
  const bound = (b: Schema): Schema => ({ ...b, minimum: -L.magnitude, maximum: L.magnitude });
  return {
    ...METRIC_FILE_SCHEMA,
    properties: {
      ...props,
      name: { ...appText(120), minLength: 1 },
      description: appText(L.metricDescription),
      category: appText(60),
      unit: appText(20),
      targetMin: bound(props.targetMin),
      targetMax: bound(props.targetMax),
    },
  };
})();
const EXPORT_METRIC_SCHEMA_2 = metricFileSchema2(appText(L.metricCalculationNote), EXPORT_METRIC_SCHEMA_1);
const EXPORT_METRIC_SCHEMA_3 = metricFileSchema3(EXPORT_METRIC_SCHEMA_2);
// /4 carries a Rating (spec 0122); an older Ziffr refuses it by the format with the words "this Ziffr reads ...".
const EXPORT_METRIC_SCHEMAS = { v1: EXPORT_METRIC_SCHEMA_1, v2: EXPORT_METRIC_SCHEMA_2, v3: EXPORT_METRIC_SCHEMA_3, v4: metricFileSchema4(EXPORT_METRIC_SCHEMA_3), v5: metricFileSchema5(metricFileSchema4(EXPORT_METRIC_SCHEMA_3)) };

/** The label of a part that has counterparts in other Workspaces (GLOSSARY: Lineage id; spec 0136). */
const LINEAGE: Schema = { type: "string", pattern: "^[0-9a-f]{32}$", description: "Equal labels mark parts that belong together across the Workspaces of an Organisation. It is a label, not an id: an import gives equal labels one new lineage id of its own. Left out for a part that has no counterpart." };

/** The JSON Schema of one line of ziffr.workspace-export/1: the one definition the checks run and docs/reference is
 * generated from. The documents inside a record (`metric`, `dashboard`, ...) are held to their own published schemas. */
export const WORKSPACE_EXPORT_SCHEMA: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://ziffr.net/schemas/ziffr.workspace-export-1.json",
  title: "Ziffr Workspace Export, one line (ziffr.workspace-export/1)",
  description: "One record of a Workspace Export: a file of JSON Lines that holds a whole Workspace for another Installation to import, with no secret, key, Connection link or sealed data. The first line is a header, the last an end record, and a record names only records before it.",
  oneOf: [
    record("header", "The first line: what the file is and the Workspace's own settings.", {
      format: { enum: [...WORKSPACE_EXPORT_FORMATS], description: "The format and its version: version 12 for a file with `expectedDays`, else version 11 for a file with a `provisional` value, else version 7 for a file with a saved App Look, else version 6 for a file with a `lineage` label, else version 5 for a file with more Tags, Slots, widgets or Metrics than version 4 holds, else version 4 for a file with a Value Note, Lock, Approval, decision, Thread, Snapshot, Alert, Retention, Contact, Stand-in or asking schedule, else version 3 for a file with an `offer` record, else version 2 for a file with a `total` record, else version 1." },
      ziffr: { type: "string", maxLength: 40, pattern: "^[0-9]{1,4}\\.[0-9]{1,4}\\.[0-9]{1,4}(?:-[0-9A-Za-z.-]{1,30})?$", description: "The Ziffr release that wrote the file." },
      exportedAt: INSTANT,
      protection: { type: "string", maxLength: 32, pattern: "^[a-z][a-z0-9-]{0,31}$", description: "How the file is protected. Only `none` (not encrypted) is known today; a file whose protection this Ziffr does not know is refused, so a later version can add a passphrase without a new file version. Left out in older files, which are `none`." },
      digest: { type: "string", pattern: "^sha256:[0-9a-f]{64}$", description: "The SHA-256 of the text of everything after the header line (every later line with its line break), as `sha256:` and 64 hex digits. A reader checks it before it reads any record and refuses a file that was damaged or cut off. It does not prove who wrote the file or that nobody edited it: anyone can write a new digest or leave it out. Left out in older files." },
      workspace: obj({
        name: { ...appText(80), minLength: 1 },
        timeZone: { type: "string", maxLength: 64, pattern: "^[A-Za-z][A-Za-z0-9_+/-]{0,63}$", description: "A time zone name such as “Europe/Berlin”." },
        language: { type: "string", maxLength: 5, pattern: "^[a-z]{2}(?:-[A-Z]{2})?$", description: "A language such as “en” or “de-AT”." },
        yearStart: { type: "integer", minimum: 1, maximum: 12, description: "The month the Workspace's year starts in (its Fiscal Year); left out, January." },
        attainmentMethod: { enum: ["ratio", "distance"], description: "How Attainment is computed in the Workspace." },
        fontSet: fontSetKey("The team's default Font Set"),
        holdSending: { type: "boolean", description: "The Workspace holds what goes out. An import turns the hold on again, with no testers." },
        stage: { enum: ["build", "test", "live"], description: "The Workspace's Stage, a label only. A file with this field is read by a Ziffr that knows Stages." },
      }, ["name"], "The settings of the Workspace an Owner chose."),
    }, ["format", "ziffr", "exportedAt", "workspace"]),
    record("group", "A Group of people.", { id: id("this Group"), name: { ...appText(80), minLength: 1 } }, ["id", "name"]),
    record("theme", "A Theme of the Workspace, as a Theme file (ziffr.theme/1 to /3).", { id: id("this Theme"), lineage: LINEAGE, theme: { type: "object", description: "A ziffr.theme/1, /2 or /3 document, checked by its own schema." } }, ["id", "theme"]),
    record("app_look", "A saved App Look of the Workspace: the colours, fonts and corners of Ziffr's own screens.", { id: id("this App Look"), name: { ...appText(60), minLength: 1 }, look: { type: "object", description: "An App Look document, checked again by the importing Ziffr." }, applied: { type: "boolean", description: "The Workspace wears this look. At most one of a file does." } }, ["id", "name", "look"]),
    record("kit", "A priced Starter Kit: what it made of this file, and the last day of its trial. An import locks it after that day unless the Unlock Code in it verifies again.", {
      pack: { type: "string", minLength: 3, maxLength: 100 },
      name: { type: "string", minLength: 1, maxLength: 200 },
      price: { type: "string", maxLength: 200 },
      priceDescription: { type: "string", maxLength: 1000 },
      links: { type: "array", maxItems: 20, items: obj({ title: { type: "string", maxLength: 200 }, description: { type: "string", maxLength: 1000 }, url: { type: "string", maxLength: 2000, pattern: "^https?://" }, opens: { enum: ["trial", "unlock"] } }, ["title", "url", "opens"]) },
      trialLastDay: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      unlockNumber: { type: "string", pattern: "^ZF(-[2-9A-HJKMNP-TV-Z]{4}){4}$" },
      unlockCode: { type: "string", maxLength: 600 },
      ...Object.fromEntries(["metrics", "dashboards", "decks", "workflows"].map((k) => [k, { type: "array", maxItems: 10_000, items: id(`one of the file's ${k}`) } satisfies Schema])),
    }, ["pack", "name", "price", "trialLastDay"]),
    record("person", "A person, as an invitation the new Owner chooses to send. Nothing of their account travels.", {
      id: id("this person"),
      name: { ...appText(L.name), minLength: 1 },
      email: { type: "string", minLength: 3, maxLength: L.email, pattern: "^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$", description: "an email address, such as “ada@example.com”" },
      role: { enum: ["admin", "member", "guest"], description: "The Workspace Role to invite them with. The Owner of the old Workspace is listed as an admin: the person who imports becomes the Owner." },
      groups: refs("the Groups they belong to", L.groupsOfPerson),
    }, ["id", "name", "email", "role"]),
    record("metric", "A Metric: its Description, Other Names, Tags, owner and Submitters. Its values are separate records.", {
      id: id("this Metric"), lineage: LINEAGE,
      key: itemKey("the Metric's key, which a Derived Metric's formula names as {key}: lower-case letters, digits and dashes, unique in the file"),
      metric: { type: "object", description: "A ziffr.metric/1, /2, /3, /4 or /5 document (/4 for a Rating, /5 for a Metric that does not always ask for a note; such a file is version 9), checked by its schema with the text rules of the app instead of the Pack's: any text without control or direction characters, a description and a Calculation Note of up to 2000 characters each and Target bounds up to 10^15." },
      otherNames: { type: "array", maxItems: L.otherNames, items: { ...appText(L.otherName), minLength: 1 }, description: "The Metric's Other Names, the other words it is known by. A file with such a record is read by a Ziffr that knows Other Names." },
      tags: { type: "array", maxItems: L.tags, items: { ...appText(L.tag), minLength: 1 }, description: "The Tags put on the Metric." },
      owner: ref("the person who owns it"),
      submitters: refs("the people who send its values", L.submitters),
      allowedMin: number("The lowest value the Metric can hold (its Allowed range), as a number of at most 10^15 either way. Left out when it has none; a Derived Metric has none. A restore does not check the values against it."),
      allowedMax: number("The highest value the Metric can hold (its Allowed range); not below the lowest. Left out when it has none."),
      hidden: { type: "boolean", description: "The Metric is hidden from lists (a Hidden Metric): it is left out of lists and pickers and still takes values and can be used in calculations. A display setting, not a permission. Left out when it is not hidden, as in a file written before this existed." },
      hierarchyCell: { type: "boolean", description: "The Metric is a Hierarchy cell: it is left out of ordinary lists and reads and loaded only where a Hierarchy or its own people ask for it. A display and load setting, not a permission. Left out when it is not one, as in a file written before this existed." },
      acceptsFuture: { type: "boolean", description: "The Metric takes values for periods not yet begun (its forecasts). Left out when it does not." },
      expectedDays: { type: "integer", minimum: 0, maximum: 90, description: "Within how many days after a period ends the Metric's number is expected from a Feed (Expected By). Left out when it has the default of 3; a Derived Metric has none." },
    }, ["id", "key", "metric"]),
    record("total", "What makes a Metric of the file a Total, a sum over a list of Metrics: its record then has no formula. A file with such a record is read by a Ziffr that knows Totals.", {
      metric: ref("the Metric that is the Total"),
      targets: { enum: ["own", "parts"], description: "Where its target comes from: its own Target Range and Target Series, or those of the Metrics it adds up." },
      open: { type: "boolean", description: "Whether its owner showed it to people who do not see every Metric it adds up. An import leaves it closed." },
      parts: { type: "array", minItems: 0, maxItems: L.totalParts, items: obj({ metric: ref("a Metric it adds up"), first: PERIOD_START, last: PERIOD_START }, ["metric", "first"]), description: "The Metrics it adds up, each with the first period it counts in and, once it has left, the last." },
    }, ["metric", "targets", "open", "parts"]),
    record("dashboard", "A dashboard, as a ziffr.dashboard-template/1 document and the Metrics that fill its Slots.", { id: id("this dashboard"), lineage: LINEAGE, dashboard: { type: "object", description: "A ziffr.dashboard-template/1 document, checked by its own schema." }, slots, fontSet: fontSetKey("The dashboard's own Font Set"), metricSet: { ...refs("the Metrics of the dashboard's Metric Set, in order; left out, none. A file with this field is read by a Ziffr that knows Metric Sets", METRIC_SET_MAX, 1) }, archived: archivedField("dashboard") }, ["id", "dashboard", "slots"]),
    record("deck", "A deck, as a ziffr.deck-template/1 document, the Metrics that fill its Slots and its Theme.", { id: id("this deck"), lineage: LINEAGE, deck: { type: "object", description: "A ziffr.deck-template/1 document, checked by its own schema." }, slots, theme: ref("the Theme it starts with"), fontSet: fontSetKey("The deck's own Font Set"), archived: archivedField("deck") }, ["id", "deck", "slots"]),
    record("workflow", "A Workflow, as a ziffr.workflow-template/1 document and the Metrics it asks for.", { id: id("this Workflow"), lineage: LINEAGE, workflow: { type: "object", description: "A ziffr.workflow-template/1 document, checked by its own schema." }, metrics: refs("the Metrics it asks for", L.workflowMetrics, 1),
      asking: obj({
        hour: { oneOf: [{ type: "integer", minimum: 0, maximum: 23 }, { type: "null" }], description: "The whole hour of the Workspace's day it asks at; null: at the Workspace's run hour." } as Schema,
        days: { oneOf: [
          obj({ kind: { const: "every_day" } }, ["kind"]),
          obj({ kind: { const: "weekdays" } }, ["kind"]),
          obj({ kind: { const: "chosen_weekdays" }, days: { type: "array", minItems: 1, maxItems: 7, items: { type: "integer", minimum: 1, maximum: 7 } } }, ["kind", "days"]),
          obj({ kind: { const: "every_n_days" }, n: { type: "integer", minimum: 1, maximum: 365 }, from: PERIOD_START }, ["kind", "n", "from"]),
          obj({ kind: { const: "month_day" }, day: { oneOf: [{ type: "integer", minimum: 1, maximum: 31 }, { const: "last" }] } as Schema }, ["kind", "day"]),
        ] } as Schema,
      }, ["hour", "days"], "The Workflow's own asking days and hour (its Prompt rule); left out when it runs with the Workspace's daily run. A file with this field is version 4. A Prompt an import carries sends nothing until its Owner says so.") }, ["id", "workflow", "metrics"]),
    record("share", "A dashboard, deck or Metric shown to a Group or a person.", {
      of: obj({ kind: { enum: ["dashboard", "deck", "metric"] }, id: ref("what is shared") }, ["kind", "id"]),
      with: obj({ kind: { enum: ["group", "person"] }, id: ref("who it is shared with") }, ["kind", "id"]),
    }, ["of", "with"]),
    record("offer", "An Offer of a Metric of this Workspace to another Workspace of its Organisation (`made`), or one made to this Workspace (`received`): who and what, never a value. A file with such a record is read by a Ziffr that knows Offers; an import makes none.", {
      direction: { enum: ["made", "received"], description: "`made` by this Workspace, or `received` by it." },
      metric: ref("the Metric offered (made only)"),
      name: { ...appText(L.name), minLength: 1, description: "The Metric's name." },
      workspace: { ...appText(L.name), minLength: 1, description: "The name of the other Workspace." },
      state: { enum: ["live", "paused", "ended"], description: "live: served now; paused: not served now (the Metric is archived, the person who made it may no longer offer it, or the other Workspace no longer takes it); ended: never served again." },
      madeAt: INSTANT,
      endedAt: INSTANT,
      beyondMembers: { type: "boolean", description: "Whether the Offer's switch for Beyond members is on (made only)." },
    }, ["direction", "name", "workspace", "state", "madeAt"]),
    record("note", "A Value Note on one period of a Metric of the file: its words now, who wrote it as a name and when, and its earlier words. A removed or deleted note never travels. A file with such a record is version 4, one with `history` or `replaced` version 9.", {
      metric: ref("the Metric"), period: PERIOD_START, text: { ...appText(L.noteText), minLength: 1, description: "The note's words, on one line." }, by: { ...appText(L.name), minLength: 1, description: "Who wrote it, as a name, never an id." }, at: INSTANT,
      replaced: { type: "boolean", description: "The value the note was about has since been replaced: it stands in the history only." },
      history: { type: "array", maxItems: 49, items: obj({ text: { ...appText(L.noteText), minLength: 1 }, by: { ...appText(L.name), minLength: 1 }, at: INSTANT }, ["text", "at"]), description: "The earlier words of the note, oldest first." },
    }, ["metric", "period", "text", "at"]),
    record("lock", "The period of a Metric takes no more values. An import locks it after its values. A file with such a record is version 4.", { metric: ref("the Metric"), period: PERIOD_START }, ["metric", "period"]),
    record("approval", "A value waiting for an Approval: the period, who is asked and the words of the task. A file with such a record is version 4.", {
      metric: ref("the Metric"), period: PERIOD_START, assignee: ref("the person asked"), asker: ref("the person who asked"), text: { ...appText(L.threadText), minLength: 1 }, at: INSTANT,
      leftOut: { type: "boolean", description: "Not waiting: the value is left out of every number until a new one comes. Version 10." }, heldForRange: { type: "boolean", description: "Whether the value is held because it lies outside the Metric's Allowed range." },
    }, ["metric", "period", "text", "at"]),
    record("decision", "An Approval that was decided: the period, who decided as a name and when. A file with such a record is version 4.", {
      metric: ref("the Metric"), period: PERIOD_START, by: { ...appText(L.name), minLength: 1, description: "Who decided it, as a name." }, at: INSTANT, outcome: { enum: ["approved", "sent_back"], description: "What was decided, where known. Version 10." }, hold: { type: "boolean", description: "It was a value held outside its Allowed range." },
    }, ["metric", "period", "at"]),
    record("thread", "The question or task of an Action about a period of a Metric and its replies, as names and text on one line. A file with such a record is version 4.", {
      metric: ref("the Metric"), period: PERIOD_START, text: { ...appText(L.threadText), minLength: 1 }, by: { ...appText(L.name), minLength: 1, description: "Who asked, as a name." }, assignee: { ...appText(L.name), minLength: 1, description: "Who was asked, as a name." },
      status: { enum: ["open", "answered", "closed"] }, at: INSTANT,
      messages: { type: "array", maxItems: L.threadMessages, items: obj({ by: { ...appText(L.name), minLength: 1 }, text: { ...appText(L.threadText), minLength: 1 }, at: INSTANT }, ["text", "at"]), description: "The replies, oldest first." },
      repliesLeftOut: { type: "integer", minimum: 1, maximum: 1_000_000, description: "How many replies stay behind because the line would be too long or the Thread has more than the file holds." },
    }, ["metric", "period", "text", "status", "at"]),
    record("snapshot", "A Snapshot of a dashboard of the file: its period, its words and the fixed numbers it kept of the Metrics of the file. A file with such a record is version 4.", {
      dashboard: ref("the dashboard"), label: { ...appText(L.name), minLength: 1 }, start: PERIOD_START, end: PERIOD_START, takenAt: INSTANT, shown: { type: "boolean", description: "Whether it is shown (not a draft)." },
      name: { ...appText(L.name), minLength: 1, description: "The dashboard's name then." }, intro: appText(L.threadText, "The introduction written after it was taken, on one line."),
      rests: { type: "array", maxItems: L.snapshotFigures, items: obj({ total: ref("the Total"), parts: { type: "array", maxItems: 2 * L.totalParts, items: ref("a Metric it counted") } }, ["total", "parts"]), description: "What figures of Totals rested on. Version 10." },
      figures: { type: "array", maxItems: L.snapshotFigures, items: obj({ metric: ref("the Metric"), period: PERIOD_START, value: number("The value it kept."), rests: { type: "array", maxItems: L.restsPerFigure, items: { type: "integer", minimum: 0, maximum: L.snapshotFigures - 1 } } }, ["metric", "period", "value"]), description: "The values it kept of the Metrics of the file." },
    }, ["dashboard", "label", "start", "end", "takenAt", "shown", "figures"]),
    record("alert", "One of the exporting Owner's own Alerts on a Metric of the file; never another person's. No Webhook travels. A file with such a record is version 4.", {
      metric: ref("the Metric"), person: ref("the Owner whose Alert it is"),
      condition: { enum: ["share_of_target", "at_or_above", "below", "changed_more", "missing_after_due"] },
      level: { type: "string", maxLength: 20, pattern: "^-?[0-9]{1,15}(?:\\.[0-9]{1,8})?$", description: "The share in % or the value the condition names." },
      delivery: { type: "string", maxLength: 32, pattern: "^[a-z][a-z_]{0,31}$", description: "The Delivery Preference it uses." }, includeUnapproved: { type: "boolean" }, paused: { type: "boolean" },
    }, ["metric", "person", "condition", "delivery", "includeUnapproved", "paused"]),
    record("retention", "A confirmed Retention: a Metric's own, or the Workspace's default when `metric` is left out. A file with such a record is version 4.", {
      metric: ref("the Metric"), keepMonths: { type: "integer", minimum: 13, maximum: 1200 }, then: { enum: ["condense", "delete"] }, into: { enum: ["day", "week", "month", "quarter", "year"], description: "What it condenses into; only with `condense`." },
    }, ["keepMonths", "then"]),
    record("contact", "A Contact: name, the email address when there is one, and the Metrics they submit. No chat link and no phone number travels. A file with such a record is version 4.", {
      id: id("this Contact"), name: { ...appText(L.name), minLength: 1 },
      email: { type: "string", minLength: 3, maxLength: L.email, pattern: "^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$" },
      submits: refs("the Metrics they submit", L.workflowMetrics),
    }, ["id", "name", "submits"]),
    record("standin", "The person named to stand in for a submitter of a Metric. An import makes an invitation switched off until both people have joined. A file with such a record is version 4.", {
      metric: ref("the Metric"), submitter: ref("the submitter"), standIn: ref("the Stand-in"),
    }, ["metric", "submitter", "standIn"]),
    record("target", "The Target Range of one period of a Metric (a Target Series entry).", { metric: ref("the Metric"), period: PERIOD_START, min: number("The lower end."), max: number("The upper end.") }, ["metric", "period"]),
    record("projection", "A value for a future period of a Metric.", { metric: ref("the Metric"), period: PERIOD_START, value: number("The projected value.") }, ["metric", "period", "value"]),
    record("value", "One observation of a Metric for one period.", {
      metric: ref("the Metric"),
      period: PERIOD_START,
      value: number(`The value, with at most ${L.decimals} decimals.`),
      recordedAt: INSTANT,
      source: { enum: ["web_form", "mail", "slack", "teams", "telegram", "whatsapp", "api", "import"], description: "Where it arrived from; an import records every value as an Import whatever this says." },
      submittedBy: { ...appText(L.name), minLength: 1, description: "Who submitted it, as a name, never an id." },
      enteredBy: { ...appText(L.name), minLength: 1, description: "Who entered it for the submitter (a Filled-in Value), as a name, never an id. Left out when the submitter entered it." },
      forecast: { type: "boolean", description: "The value is a forecast: given before its period began, with no actual since. A period that has not begun takes no other value, and an import leaves any other out. Left out when it is none." },
      note: { ...appText(1000), minLength: 1, description: "The Value Note a forecast was given with. Only a value marked `forecast` has one here." },
      waitsForApproval: { type: "boolean", description: "A forecast outside the Allowed range that still waits for Approval: an import keeps it waiting. Left out when it does not." },
      approvedBy: { ...appText(L.name), minLength: 1, description: "Who approved a forecast that was outside the Allowed range, as a name, never an id. An import keeps it approved, so it cannot be undone. Only a value marked `forecast` has one; left out when nobody approved it." },
      provisional: { type: "boolean", description: "A Provisional value: given for a period that was still running, in answer to an Update Request. It never counts as the period's value. Left out when it is none." },
      asOf: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "The day a Provisional value stands for. A value marked `provisional` has one, no other." },
      breakdown: { type: "array", maxItems: L.breakdown, items: obj({ label: { ...appText(L.label), minLength: 1 }, value: number("The part of the value."), parent: { ...appText(L.label), minLength: 1, description: "The label of the row of this Breakdown that this one is a part of: a row of the same list, at most 4 levels down; left out for a row at the top." } }, ["label", "value"]), description: "Labelled values that split the observation, each optionally a part of another row of the list (parent)." },
    }, ["metric", "period", "value"]),
    record("end", "The last line: how many records of each kind the file holds.", {
      counts: obj(Object.fromEntries(Object.keys(L.perKind).map((k) => [k, { type: "integer", minimum: 0, maximum: L.perKind[k as Counted] } satisfies Schema])), Object.keys(L.perKind).filter((k) => !(WORKSPACE_EXPORT_OPTIONAL_COUNTS as readonly string[]).includes(k)), "The records of each kind, header and end not counted; `total`, `offer` and the kinds of version 4 only where the file holds one."),
    }, ["counts"]),
  ],
};

// ---------------------------------------------------------------------------------------------------------------------
// The checks.

/** Field names a record may never carry, whatever its schema: said in words instead of "is not a field here". */
const SECRETISH = /key|secret|token|password|cipher|webhook|connector|credential|sealed|signature|session|cookie|salt|nonce|slack|telegram|chat|auth|private|hash|\biv\b/i;

/** The day of a `YYYY-MM-DD` text, or null when it is not a real day between the first and last year. */
function realDay(text: string): { y: number; m: number; d: number } | null {
  const [y, m, d] = text.split("-").map(Number);
  if (y < L.firstYear || y > L.lastYear) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? { y, m, d } : null;
}
/** Whether a `YYYY-MM-DDTHH:MM:SS(.sss)Z` text is a real moment between the first and last year. */
function realInstant(text: string): boolean {
  if (!realDay(text.slice(0, 10))) return false;
  const [h, mi, s] = [Number(text.slice(11, 13)), Number(text.slice(14, 16)), Number(text.slice(17, 19))];
  return h < 24 && mi < 60 && s < 60;
}
/** Whether `v` has no more than `places` decimals. */
const decimalsOk = (v: number, places: number) => Number(v.toFixed(places)) === v;
/** Whether `zone` is a time zone this runtime knows. */
function zoneOk(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
/** Whether a day starts a period of this length: a Monday for a week, the first of the month, of a quarter or of the
 * year as the Workspace's year starts (`yearStart`, 1 to 12), and any day for a day. */
function startsPeriod(day: { y: number; m: number; d: number }, period: Period, yearStart: number): boolean {
  if (period === "week") return new Date(Date.UTC(day.y, day.m - 1, day.d)).getUTCDay() === 1;
  if (period === "day") return true;
  if (day.d !== 1) return false;
  const away = (day.m - yearStart + 12) % 12;
  return period === "month" || (period === "quarter" ? away % 3 === 0 : away === 0);
}

/** The result of checking a whole text: the file's counts, or every problem found (the first 50). */
export type WorkspaceExportCheck = { ok: true; header: HeaderRecord; counts: Record<Counted, number>; records: number } | { ok: false; problems: Problem[] };

/** What the checker keeps of a Metric: enough to check what later records say of it. */
type MetricInfo = {
  key: string; period: Period; line: number; derived: boolean; aggregation: string;
  /** What a Total and the Metrics it adds up share: period, Aggregation, unit and number format. */
  adds: string;
};

/** A dashboard record's Metric Set: each label names a Metric listed before, none twice. */
function metricSetOf(r: DashboardRecord, known: (kind: "metric", label: string, path: string) => void, distinct: (path: string, list: string[], what: string) => void): void {
  r.metricSet?.forEach((m, i) => known("metric", m, `metricSet[${i}]`));
  if (r.metricSet) distinct("metricSet", r.metricSet, "Metric");
}

/**
 * Checks a Workspace Export one line at a time, holding only the labels of what it has read (never the values), so
 * a reader streams a file of any size within its limits. `line()` is called once per line, in order, and returns that
 * line's problems with the record when it is sound; `finish()` returns what only the whole file shows. Nothing is
 * written anywhere: the caller decides what a problem means (an import stops at the first).
 */
export class WorkspaceExportChecker {
  private n = 0;
  private step = 0;
  private header: HeaderRecord | undefined;
  private ended = false;
  /** Labels by kind: the records already read that a later record may name. */
  private appliedLook = false;
  private readonly ids = { group: new Set<string>(), theme: new Set<string>(), app_look: new Set<string>(), person: new Set<string>(), dashboard: new Set<string>(), deck: new Set<string>(), workflow: new Set<string>() };
  private readonly metrics = new Map<string, MetricInfo>();
  private readonly metricKeys = new Map<string, number>();
  private readonly metricEntries = new Map<string, { entry: FormulaEntry; formula?: string; line: number }>();
  private readonly emails = new Set<string>();
  private readonly shares = new Set<string>();
  private readonly counts: Record<Counted, number> = { group: 0, theme: 0, app_look: 0, person: 0, metric: 0, total: 0, dashboard: 0, deck: 0, workflow: 0, share: 0, kit: 0, offer: 0, target: 0, projection: 0, value: 0, note: 0, lock: 0, approval: 0, decision: 0, thread: 0, snapshot: 0, alert: 0, retention: 0, contact: 0, standin: 0 };
  /** The last target and projection read, as `metric period`: each kind is listed in strictly rising order, so a repeat is seen with no memory. */
  private last = { target: "", projection: "" };
  private declared: Counts | undefined;
  private readonly totals = new Set<string>();
  private readonly contacts = new Set<string>();
  private readonly contactEmails = new Set<string>();

  /** The lines read so far. */
  get lines(): number {
    return this.n;
  }
  /** The header, once the first line was sound. */
  get headerRecord(): HeaderRecord | undefined {
    return this.header;
  }
  /** The records of each kind read so far. */
  get recordCounts(): Readonly<Record<Counted, number>> {
    return this.counts;
  }

  /** Checks the next line of the file (without its line break). */
  line(text: string): { ok: true; record: WorkspaceExportRecord } | { ok: false; problems: Problem[] } {
    this.n++;
    const n = this.n;
    const fail = (path: string, message: string): { ok: false; problems: Problem[] } => ({ ok: false, problems: [{ path, line: n, message }] });
    if (this.n > L.records) return fail("", `The file has more than ${L.records.toLocaleString("en")} lines.`);
    if (this.ended) return fail("", "There is more after the end record: the file ends with it.");
    if (text.trim() === "") return fail("", "This line is empty: every line is one record.");
    const parsed = parseJson(text, { maxBytes: L.lineBytes, maxDepth: L.depth });
    if (!parsed.ok) return { ok: false, problems: parsed.problems.map((p) => ({ ...p, line: n })) };
    const value = parsed.value;
    if (value === null || typeof value !== "object" || Array.isArray(value)) return fail("", "must be an object: a record.");
    const raw = value as Record<string, unknown>;
    const kind = raw.kind;
    if (typeof kind !== "string" || !(WORKSPACE_EXPORT_KINDS as readonly string[]).includes(kind)) {
      return fail("kind", typeof kind === "string" ? `“${kind.slice(0, 40)}” is not a record this Ziffr reads in ${WORKSPACE_EXPORT_FORMAT}; the kinds are ${WORKSPACE_EXPORT_KINDS.map((k) => `“${k}”`).join(", ")}.` : `needs the field “kind”: one of ${WORKSPACE_EXPORT_KINDS.map((k) => `“${k}”`).join(", ")}.`);
    }
    if (n === 1 && kind !== "header") return fail("kind", "The first line of a Workspace Export is its header.");
    if (n > 1 && kind === "header") return fail("kind", "A second header: the header is the first line only.");
    if (n === 1) {
      const fmt = raw.format;
      if (typeof fmt === "string" && fmt.startsWith("ziffr.workspace-export/") && !(WORKSPACE_EXPORT_FORMATS as readonly string[]).includes(fmt)) {
        return fail("format", `This file is in format ${fmt.slice(0, 40)}; this Ziffr reads ${WORKSPACE_EXPORT_FORMATS.join(", ")}.`);
      }
    }
    const k = kind as WorkspaceExportKind;
    if (STEP[k] < this.step) return fail("kind", `A “${k}” record comes after records that must follow it: the file lists ${WORKSPACE_EXPORT_KINDS.map((x) => `“${x}”`).join(", ")} in that order.`);
    this.step = STEP[k];
    // Every record counts, sound or not, so the end record's counts are compared with what the file holds.
    if (k in L.perKind && ++this.counts[k as Counted] > L.perKind[k as Counted]) return fail("kind", `The file holds more than ${L.perKind[k as Counted].toLocaleString("en")} “${k}” records.`);

    // Fields that name a secret are refused in words, before the closed schema says only "not a field here".
    const branch = WORKSPACE_EXPORT_SCHEMA.oneOf!.find((b) => b.properties?.kind?.const === k);
    for (const f of Object.keys(raw)) if (SECRETISH.test(f) && !Object.prototype.hasOwnProperty.call(branch?.properties ?? {}, f)) return fail(f, "is a secret, a key or a link to another system: a Workspace Export never carries one.");

    const problems = checkSchema(WORKSPACE_EXPORT_SCHEMA, raw).map((p) => ({ ...p, line: n }));
    if (problems.length) {
      this.registerLabel(k, raw);
      return { ok: false, problems };
    }
    const out: Problem[] = [];
    const at = (path: string, message: string) => void (out.length < MAX_PROBLEMS && out.push({ path, line: n, message }));
    this.meaning(k, raw as unknown as WorkspaceExportRecord, at);
    if (out.length) return { ok: false, problems: out };
    return { ok: true, record: raw as unknown as WorkspaceExportRecord };
  }

  /** Checks what only the whole file shows: that it ends with its end record, that the counts match, and the formulas
   * of Derived Metrics, which may name Metrics listed after them. */
  finish(): Problem[] {
    const out: Problem[] = [];
    const at = (line: number | null, path: string, message: string) => void (out.length < MAX_PROBLEMS && out.push({ path, line, message }));
    if (this.n === 0) return [{ path: "", line: null, message: "The file is empty." }];
    if (!this.ended) at(this.n, "", "The file has no end record: it may have been cut off while it was written or downloaded.");
    else if (this.declared) {
      for (const k of Object.keys(this.counts) as Counted[]) if ((this.declared[k] ?? 0) !== this.counts[k]) at(this.n, `counts.${k}`, `says ${(this.declared[k] ?? 0).toLocaleString("en")} but the file holds ${this.counts[k].toLocaleString("en")}.`);
    }
    // The entries are listed once and the loop stops at the problem limit, so 10,000 formulas cost one pass each.
    const entries = new Map([...this.metricEntries.values()].map((e) => [e.entry.key, e.entry] as const));
    for (const { entry, formula, line } of this.metricEntries.values()) {
      if (out.length >= MAX_PROBLEMS) break;
      if (formula === undefined) continue;
      const why = checkPackFormula(formula, entries, { key: entry.key, period: entry.period });
      if (why) at(line, "metric.formula", why);
    }
    return out;
  }

  /** Remembers a label of a record that failed its schema, when it has a sound one, so later records do not all fail for its sake. */
  private registerLabel(k: WorkspaceExportKind, raw: Record<string, unknown>) {
    const label = raw.id;
    if (typeof label !== "string" || !new RegExp(ID).test(label)) return;
    if (k === "metric") {
      if (!this.metrics.has(label)) this.metrics.set(label, { key: typeof raw.key === "string" ? raw.key : "", period: "day", line: this.n, derived: false, aggregation: "", adds: "" });
    } else if (k in this.ids) (this.ids[k as keyof typeof this.ids]).add(label);
  }

  /** Content beyond what versions 1 to 4 held makes a file version 5, which an older Ziffr refuses by its format name. */
  private roomy(r: WorkspaceExportRecord, at: (path: string, message: string) => void) {
    const over = r.kind === "header" ? null : exportOverOlderLimits(r);
    if (over && !formatFrom(this.header?.format, WORKSPACE_EXPORT_ROOMY_FORMAT)) at("kind", `A file with ${over} is ${WORKSPACE_EXPORT_ROOMY_FORMAT}, and its header says so.`);
  }

  /** The header record: it is kept for the format checks of later records. */
  private headerMeaning(r: HeaderRecord, at: (path: string, message: string) => void) {
    this.header = r;
    if (r.protection !== undefined && r.protection !== WORKSPACE_EXPORT_PROTECTION_NONE) at("protection", `“${r.protection}” is a kind of protection this Ziffr does not know, so it cannot read this file. This Ziffr reads only files that are not protected (“none”): open the file with a newer Ziffr.`);
    if (!realInstant(r.exportedAt)) at("exportedAt", "is not a real moment between the years 1900 and 2200.");
    if (r.workspace.timeZone !== undefined && !zoneOk(r.workspace.timeZone)) at("workspace.timeZone", `“${r.workspace.timeZone}” is not a time zone this Ziffr knows.`);
  }

  private kit(r: KitRecord, at: (path: string, message: string) => void) {
    if (!formatFrom(this.header?.format, WORKSPACE_EXPORT_KITS_FORMAT)) at("kind", `A file with a “kit” record is ${WORKSPACE_EXPORT_KITS_FORMAT}, and its header says so.`);
    if (Number.isNaN(Date.parse(r.trialLastDay)) || new Date(r.trialLastDay).toISOString().slice(0, 10) !== r.trialLastDay) at("trialLastDay", "is no day of the calendar.");
  }

  /** A saved App Look: its format, its size, and that only one is worn. */
  private appLook(r: AppLookRecord, at: (path: string, message: string) => void) {
    if (!formatFrom(this.header?.format, WORKSPACE_EXPORT_LOOKS_FORMAT)) at("kind", `A file with an “app_look” record is ${WORKSPACE_EXPORT_LOOKS_FORMAT}, and its header says so.`);
    if (new TextEncoder().encode(JSON.stringify(r.look)).length > 12_000) at("look", "is larger than an App Look may be.");
    if (r.applied) {
      if (this.appliedLook) at("applied", "is true for another App Look too: a Workspace wears one.");
      this.appliedLook = true;
    }
  }

  /** A metric record's document is in a format this file may hold: notes need their header, and "hidden" is said on the record. */
  private metricFormat(m: MetricFile, at: (field: string, message: string) => void): void {
    if (m.format === METRIC_FILE_FORMAT_5 && !formatFrom(this.header?.format, WORKSPACE_EXPORT_NOTES_FORMAT)) at("metric", `A file with a ${METRIC_FILE_FORMAT_5} Metric is ${WORKSPACE_EXPORT_NOTES_FORMAT}, and its header says so.`);
    if (m.format === METRIC_FILE_FORMAT_6) at("metric", `A Workspace Export says "hidden" on its metric record, not in a ${METRIC_FILE_FORMAT_6} file.`);
  }

  /** What a metric record with `expectedDays` needs and may not have. */
  private expected(r: MetricRecord, m: MetricRecord["metric"], at: (path: string, message: string) => void) {
    if (r.expectedDays === undefined) return;
    if (!formatFrom(this.header?.format, WORKSPACE_EXPORT_EXPECTED_FORMAT)) at("expectedDays", `A file with this is ${WORKSPACE_EXPORT_EXPECTED_FORMAT}, and its header says so.`);
    if (m.formula !== undefined) at("expectedDays", "a Derived Metric expects no number: nobody sends it values.");
  }

  /** What a value marked `provisional` needs and may not have. */
  private provisional(r: ValueRecord, at: (path: string, message: string) => void) {
    if (r.provisional !== true) {
      if (r.asOf !== undefined) at("asOf", "is not a field here: only a value marked `provisional` has one.");
      return;
    }
    if (!formatFrom(this.header?.format, WORKSPACE_EXPORT_PROVISIONAL_FORMAT)) at("provisional", `A file with this is ${WORKSPACE_EXPORT_PROVISIONAL_FORMAT}, and its header says so.`);
    if (r.asOf === undefined || !realInstant(`${r.asOf}T00:00:00Z`)) at("asOf", "is needed on a Provisional value, as a real day.");
    if (r.forecast === true) at("forecast", "cannot be set on a Provisional value.");
    if (r.breakdown) at("breakdown", "is not a field of a Provisional value.");
  }

  /** The checks a schema cannot make: counts, labels, references, documents by their own formats, and ranges. */
  private meaning(k: WorkspaceExportKind, r: WorkspaceExportRecord, at: (path: string, message: string) => void) {
    // A label is new, and each reference names a record already read.
    const fresh = (kind: keyof typeof this.ids, label: string, path = "id") => {
      if (this.ids[kind].has(label)) at(path, `“${label}” is the label of another ${kind} of this file: every label is used once.`);
      this.ids[kind].add(label);
    };
    const known = (kind: keyof typeof this.ids | "metric", label: string, path: string) => {
      const found = kind === "metric" ? this.metrics.has(label) : this.ids[kind].has(label);
      if (!found) at(path, `names “${label}”, which is no ${kind} listed before this record.`);
    };
    const doc = (path: string, what: string, bytes: number, value: unknown) => {
      const size = new TextEncoder().encode(JSON.stringify(value)).length;
      if (size > bytes) at(path, `is ${size.toLocaleString("en")} bytes; at most ${bytes.toLocaleString("en")} are allowed for one ${what}.`);
      return size <= bytes;
    };
    const merge = (path: string, res: { ok: true } | { ok: false; problems: Problem[] }) => void (!res.ok && res.problems.forEach((p) => at(under(path, p).path, p.message)));
    const distinct = (path: string, list: string[], what: string) => void (new Set(list).size !== list.length && at(path, `names a ${what} twice.`));

    this.roomy(r, at);

    switch (r.kind) {
      case "header":
        return this.headerMeaning(r, at);
      case "group":
        return fresh("group", r.id);
      case "theme": {
        fresh("theme", r.id);
        if (doc("theme", "Theme", THEME_FILE_LIMITS.bytes, r.theme)) merge("theme", checkThemeFileValue(r.theme, new Map(), "standalone", EXPORT_THEME_SCHEMAS));
        return;
      }
      case "kit":
        return this.kit(r, at);
      case "app_look":
        fresh("app_look", r.id);
        return this.appLook(r, at);
      case "person": {
        fresh("person", r.id);
        const email = r.email.toLowerCase();
        if (this.emails.has(email)) at("email", "is the address of another person of this file: every address is used once.");
        this.emails.add(email);
        r.groups?.forEach((g, i) => known("group", g, `groups[${i}]`));
        distinct("groups", r.groups ?? [], "Group");
        return;
      }
      case "metric": {
        if (this.metrics.has(r.id)) at("id", `“${r.id}” is the label of another metric of this file: every label is used once.`);
        if (this.metricKeys.has(r.key)) at("key", `“${r.key}” is the key of the Metric on line ${this.metricKeys.get(r.key)} already: every Metric needs a key of its own.`);
        this.metricKeys.set(r.key, this.n);
        const sound = doc("metric", "Metric", L.metricBytes, r.metric);
        // A Rating of a file made before its Target was one end may carry both: the import keeps the end its Polarity fits, so the check looks at that one.
        const res = sound ? checkMetricFileValue(ratingOneEnd(r.metric), undefined, EXPORT_METRIC_SCHEMAS) : undefined;
        if (res) merge("metric", res);
        const m = res && res.ok ? res.value : (r.metric as MetricFile);
        this.metricFormat(m, at);
        this.metrics.set(r.id, { key: r.key, period: m.period, line: this.n, derived: m.formula !== undefined, adds: [m.period, m.aggregation, m.unit ?? "", m.valueFormat ?? "number"].join("\u0000"), aggregation: m.aggregation });
        this.metricEntries.set(r.id, { entry: { key: r.key, name: m.name, period: m.period, aggregation: m.aggregation, derived: m.formula !== undefined, rating: m.kind === "rating" }, formula: m.formula, line: this.n });
        if (r.owner !== undefined) known("person", r.owner, "owner");
        // The Allowed range (spec 0107): the same finite, bounded numbers as a Target, the lowest not above the highest, none on a Derived Metric.
        if (r.allowedMin !== undefined && r.allowedMax !== undefined && r.allowedMin > r.allowedMax) at("allowedMin", "is above allowedMax: the lowest allowed cannot be above the highest allowed.");
        this.expected(r, m, at);
        if ((r.allowedMin !== undefined || r.allowedMax !== undefined) && m.formula !== undefined) at("allowedMin", "a Derived Metric has no allowed range: nobody sends it values.");
        r.submitters?.forEach((p, i) => known("person", p, `submitters[${i}]`));
        distinct("submitters", r.submitters ?? [], "person");
        distinct("tags", r.tags ?? [], "Tag");
        return;
      }
      case "total": {
        if (!formatFrom(this.header?.format, WORKSPACE_EXPORT_TOTALS_FORMAT)) at("kind", `A file with a “total” record is ${WORKSPACE_EXPORT_TOTALS_FORMAT} or later, and its header says so.`);
        const total = this.metricOf(r.metric, "metric", at);
        if (this.totals.has(r.metric)) at("metric", "is a Total already: a Metric is made one once.");
        this.totals.add(r.metric);
        if (total?.derived) at("metric", "has a formula: a Total adds up a list instead.");
        r.parts.forEach((p, i) => {
          const part = this.metricOf(p.metric, `parts[${i}].metric`, at);
          this.period(p.first, `parts[${i}].first`, part, at);
          if (p.last !== undefined) this.period(p.last, `parts[${i}].last`, part, at);
          if (p.last !== undefined && p.last < p.first) at(`parts[${i}].last`, "is before the first period.");
          if (!part) return;
          if (p.metric === r.metric || part.derived || this.totals.has(p.metric)) at(`parts[${i}].metric`, "is not a Metric that takes values: a Total adds up no formula and no Total.");
          if (part.aggregation === "none" || (total && part.adds !== total.adds)) at(`parts[${i}].metric`, "does not go with the Total: its period, unit, number format and Aggregation are the Total's, and its values add up.");
        });
        distinct("parts", r.parts.map((p) => p.metric), "Metric");
        return;
      }
      case "dashboard": {
        fresh("dashboard", r.id);
        if (doc("dashboard", "dashboard", DASHBOARD_TEMPLATE_LIMITS.bytes, r.dashboard)) {
          const res = checkDashboardTemplateFileValue(r.dashboard, undefined, EXPORT_DASHBOARD_SCHEMA, EXPORT_VIEW_SCHEMA);
          // Outside a Pack nothing can be named: a suggested entry or a View Design key has nothing to point to.
          merge("dashboard", res.ok ? refusedOutsidePack(res, Object.values(dashboardTemplateReferences(res.value)).flat(), new Map()) : res);
          this.slots(r.slots, res.ok ? res.value.slots : undefined, at, known);
        }
        metricSetOf(r, known, distinct);
        return;
      }
      case "deck": {
        fresh("deck", r.id);
        if (doc("deck", "deck", DECK_TEMPLATE_LIMITS.bytes, r.deck)) {
          const res = checkDeckTemplateFileValue(r.deck, undefined, EXPORT_DECK_SCHEMAS, EXPORT_VIEW_SCHEMA);
          const refs = res.ok ? Object.values(deckTemplateReferences(res.value)).flat() : [];
          merge("deck", res.ok ? refusedOutsidePack(res, refs, new Map()) : res);
          this.slots(r.slots, res.ok ? res.value.slots : undefined, at, known);
        }
        if (r.theme !== undefined) known("theme", r.theme, "theme");
        return;
      }
      case "workflow": {
        fresh("workflow", r.id);
        if (doc("workflow", "Workflow", WORKFLOW_TEMPLATE_LIMITS.bytes, r.workflow)) merge("workflow", checkWorkflowTemplateFileValue(r.workflow, undefined, EXPORT_WORKFLOW_SCHEMA));
        r.metrics.forEach((m, i) => known("metric", m, `metrics[${i}]`));
        distinct("metrics", r.metrics, "Metric");
        return;
      }
      case "share": {
        known(r.of.kind, r.of.id, "of.id");
        known(r.with.kind, r.with.id, "with.id");
        const key = `${r.of.kind}:${r.of.id}>${r.with.kind}:${r.with.id}`;
        if (this.shares.has(key)) at("with", "is shared with already: a Share is listed once.");
        this.shares.add(key);
        return;
      }
      case "offer": {
        if (!formatFrom(this.header?.format, WORKSPACE_EXPORT_OFFERS_FORMAT)) at("kind", `A file with an “offer” record is ${WORKSPACE_EXPORT_OFFERS_FORMAT}, and its header says so.`);
        if (r.direction === "made") known("metric", r.metric ?? "", "metric");
        else if (r.metric !== undefined) at("metric", "is for an Offer this Workspace made: a received Offer names its Metric by `name` only.");
        if (r.direction === "made" && r.metric === undefined) at("metric", "needs the label of the Metric offered.");
        if (r.direction === "received" && r.beyondMembers !== undefined) at("beyondMembers", "is for an Offer this Workspace made.");
        if ((r.state === "ended") !== (r.endedAt !== undefined)) at("endedAt", "is there for an ended Offer, and only for it.");
        return;
      }
      case "note":
      case "lock":
      case "approval":
      case "decision":
      case "thread":
      case "snapshot":
      case "alert":
      case "retention":
      case "contact":
      case "standin":
        return this.afterRecord(r, at, known, distinct);
      case "target": {
        const m = this.metricOf(r.metric, "metric", at);
        this.period(r.period, "period", m, at);
        this.rising("target", r.metric, r.period, at);
        if (r.min === undefined && r.max === undefined) at("", "needs “min”, “max” or both: a Target Range has an end.");
        if (r.min !== undefined && r.max !== undefined && r.min > r.max) at("min", "is above max: the lower end of a Target Range comes first.");
        for (const f of ["min", "max"] as const) if (r[f] !== undefined && !decimalsOk(r[f]!, L.decimals)) at(f, `has more than ${L.decimals} decimals.`);
        return;
      }
      case "projection": {
        const m = this.metricOf(r.metric, "metric", at);
        this.period(r.period, "period", m, at);
        this.rising("projection", r.metric, r.period, at);
        if (!decimalsOk(r.value, L.decimals)) at("value", `has more than ${L.decimals} decimals.`);
        return;
      }
      case "value": {
        const m = this.metricOf(r.metric, "metric", at);
        this.period(r.period, "period", m, at);
        if (!decimalsOk(r.value, L.decimals)) at("value", `has more than ${L.decimals} decimals.`);
        // The schema cannot tie a field to another: what belongs to a forecast is nothing on any other value.
        if (r.forecast !== true) for (const field of ["note", "waitsForApproval", "approvedBy"] as const) if (r[field] !== undefined) at(field, "is not a field here: only a value marked `forecast` has one.");
        this.provisional(r, at);
        if (r.recordedAt !== undefined && !realInstant(r.recordedAt)) at("recordedAt", "is not a real moment between the years 1900 and 2200.");
        r.breakdown?.forEach((b, i) => {
          if (!decimalsOk(b.value, L.decimals)) at(`breakdown[${i}].value`, `has more than ${L.decimals} decimals.`);
        });
        if (r.breakdown) distinct("breakdown", r.breakdown.map((b) => b.label), "label");
        // Parents: the same reader the app uses, so a file it accepts here records without a refusal there.
        const parents = r.breakdown ? readParents(r.breakdown) : null;
        if (parents && !parents.ok) at("breakdown", parents.problem);
        return;
      }
      case "end": {
        this.ended = true;
        this.declared = r.counts;
        return;
      }
    }
  }

  /** The records of version 4: the file says so in its header, and every name is of a record listed before. */
  private afterRecord(r: Extract<WorkspaceExportRecord, { kind: (typeof WORKSPACE_EXPORT_AFTER_KINDS)[number] }>, at: (path: string, message: string) => void, known: (kind: "person" | "dashboard" | "metric", label: string, path: string) => void, distinct: (path: string, list: string[], what: string) => void) {
    if (!formatFrom(this.header?.format, WORKSPACE_EXPORT_AFTER_FORMAT)) at("kind", `A file with a “${r.kind}” record is ${WORKSPACE_EXPORT_AFTER_FORMAT}, and its header says so.`);
    const periodOf = (label: string | undefined, text: string, path: string) => {
      const m = label === undefined ? undefined : this.metrics.get(label);
      if (label !== undefined && !m) at(path === "period" ? "metric" : path, `names “${label}”, which is no metric listed before this record.`);
      this.period(text, path, m, at);
    };
    const held = (path: string) => void (!formatFrom(this.header?.format, WORKSPACE_EXPORT_HELD_FORMAT) && at(path, `A file with this is ${WORKSPACE_EXPORT_HELD_FORMAT}, and its header says so.`));
    const instant = (text: string, path: string) => void (!realInstant(text) && at(path, "is not a real moment between the years 1900 and 2200."));
    switch (r.kind) {
      case "note":
        periodOf(r.metric, r.period, "period");
        instant(r.at, "at");
        r.history?.forEach((h, i) => instant(h.at, `history[${i}].at`));
        if ((r.history || r.replaced !== undefined) && !formatFrom(this.header?.format, WORKSPACE_EXPORT_NOTES_FORMAT)) at("kind", `A file with a note’s earlier words is ${WORKSPACE_EXPORT_NOTES_FORMAT}, and its header says so.`);
        return;
      case "lock":
        return periodOf(r.metric, r.period, "period");
      case "approval":
        periodOf(r.metric, r.period, "period");
        instant(r.at, "at");
        if (r.assignee !== undefined) known("person", r.assignee, "assignee");
        if (r.asker !== undefined) known("person", r.asker, "asker");
        if (r.leftOut !== undefined) held("leftOut");
        return;
      case "decision":
        periodOf(r.metric, r.period, "period");
        if (r.outcome !== undefined) held("outcome");
        return instant(r.at, "at");
      case "thread":
        periodOf(r.metric, r.period, "period");
        instant(r.at, "at");
        r.messages?.forEach((m, i) => instant(m.at, `messages[${i}].at`));
        return;
      case "snapshot": {
        known("dashboard", r.dashboard, "dashboard");
        const a = realDay(r.start);
        const b = realDay(r.end);
        if (!a) at("start", `“${r.start}” is not a real day between the years ${L.firstYear} and ${L.lastYear}.`);
        if (!b) at("end", `“${r.end}” is not a real day between the years ${L.firstYear} and ${L.lastYear}.`);
        if (r.end < r.start) at("end", "is before the start.");
        instant(r.takenAt, "takenAt");
        if (r.rests) held("rests");
        r.rests?.forEach((x, i) => {
          for (const [n, label] of [x.total, ...x.parts].entries()) if (!this.metrics.has(label)) at(`rests[${i}]${n ? ".parts" : ".total"}`, `names “${label}”, which is no metric listed before this record.`);
          distinct(`rests[${i}].parts`, x.parts, "Metric");
        });
        r.figures.forEach((f, i) => {
          if (f.rests) distinct(`figures[${i}].rests`, f.rests.map(String), "position");
          if (f.rests?.some((n) => !r.rests?.[n])) at(`figures[${i}].rests`, "names a position that is not in `rests`.");
          if (!this.metrics.has(f.metric)) at(`figures[${i}].metric`, `names “${f.metric}”, which is no metric listed before this record.`);
          else this.period(f.period, `figures[${i}].period`, this.metrics.get(f.metric), at);
          if (!decimalsOk(f.value, L.decimals)) at(`figures[${i}].value`, `has more than ${L.decimals} decimals.`);
        });
        return;
      }
      case "alert": {
        known("metric", r.metric, "metric");
        known("person", r.person, "person");
        const needsLevel = r.condition !== "missing_after_due";
        if (needsLevel !== (r.level !== undefined)) at("level", needsLevel ? "is the share or value the condition names." : "is not for this condition.");
        return;
      }
      case "retention":
        if (r.metric !== undefined) known("metric", r.metric, "metric");
        if ((r.then === "condense") !== (r.into !== undefined)) at("into", "is what a Retention that condenses condenses into, and only that one.");
        return;
      case "contact": {
        if (this.contacts.has(r.id)) at("id", `“${r.id}” is the label of another contact of this file: every label is used once.`);
        this.contacts.add(r.id);
        if (r.email !== undefined) {
          const email = r.email.toLowerCase();
          if (this.contactEmails.has(email)) at("email", "is the address of another contact of this file: every address is used once.");
          this.contactEmails.add(email);
        }
        r.submits.forEach((m, i) => known("metric", m, `submits[${i}]`));
        if (new Set(r.submits).size !== r.submits.length) at("submits", "names a Metric twice.");
        return;
      }
      case "standin":
        known("metric", r.metric, "metric");
        known("person", r.submitter, "submitter");
        known("person", r.standIn, "standIn");
        if (r.submitter === r.standIn) at("standIn", "is the submitter: a person does not stand in for themselves.");
        return;
    }
  }

  /** The Slots of a dashboard or deck are filled: one list of Metrics each, one Metric unless the Slot takes several. */
  private slots(filled: string[][], template: { multiple?: boolean }[] | undefined, at: (path: string, message: string) => void, known: (kind: "metric", label: string, path: string) => void) {
    if (template && filled.length !== template.length) at("slots", `has ${filled.length} entries but the template has ${template.length} Slots: each Slot is filled.`);
    filled.forEach((list, i) => {
      list.forEach((m, j) => known("metric", m, `slots[${i}][${j}]`));
      if (new Set(list).size !== list.length) at(`slots[${i}]`, "names a Metric twice.");
      if (template?.[i] && !template[i].multiple && list.length !== 1) at(`slots[${i}]`, "fills a Slot that takes one Metric with " + list.length + ".");
    });
  }

  /** Targets and projections are listed by Metric label and then period, each pair once. */
  private rising(kind: "target" | "projection", metric: string, period: string, at: (path: string, message: string) => void) {
    const key = `${metric}\u0000${period}`;
    if (key <= this.last[kind]) at("period", `comes at or before the ${kind} before it: list ${kind}s by Metric label and then period, each once.`);
    else this.last[kind] = key;
  }

  /** The Metric a record names, when it was listed. */
  private metricOf(label: string, path: string, at: (path: string, message: string) => void): MetricInfo | undefined {
    const m = this.metrics.get(label);
    if (!m) at(path, `names “${label}”, which is no metric listed before this record.`);
    return m;
  }

  /** A period start is a real day, in range, and starts a period of its Metric's length. */
  private period(text: string, path: string, metric: MetricInfo | undefined, at: (path: string, message: string) => void) {
    const day = realDay(text);
    if (!day) return at(path, `“${text}” is not a real day between the years ${L.firstYear} and ${L.lastYear}.`);
    if (metric && !startsPeriod(day, metric.period, this.header?.workspace.yearStart ?? 1)) at(path, `“${text}” does not start a ${metric.period}${metric.period === "week" ? ": weeks start on a Monday" : `: a ${metric.period} starts on the first day of its ${metric.period}`}.`);
  }
}

/** The documents a record carries, which a writer can test one at a time before it makes the record. */
export type ExportDocumentKind = "metric" | "theme" | "dashboard" | "deck" | "workflow";

/** Whether one document of a record (a Metric, Theme, dashboard, deck or Workflow, as the app's text rules allow it)
 * would pass the file's checks: the first problem in words, or null. For a writer that must leave out what does not fit
 * and say so, instead of failing on the line where the file's own checks refuse it; the checker still checks every
 * line the writer writes. Stateless: nothing here knows other records, so slots and labels are the writer's to keep. */
export function exportDocumentProblem(kind: ExportDocumentKind, value: unknown): string | null {
  const first = (res: { ok: true } | { ok: false; problems: Problem[] }) => (res.ok ? null : `${res.problems[0]?.path ? `${res.problems[0].path} ` : ""}${res.problems[0]?.message ?? "does not fit the format."}`);
  const size = (bytes: number, what: string) => {
    const n = new TextEncoder().encode(JSON.stringify(value)).length;
    return n > bytes ? `is ${n.toLocaleString("en")} bytes; at most ${bytes.toLocaleString("en")} are allowed for one ${what}.` : null;
  };
  switch (kind) {
    case "metric":
      return size(L.metricBytes, "Metric") ?? first(checkMetricFileValue(value, undefined, EXPORT_METRIC_SCHEMAS));
    case "theme":
      return size(THEME_FILE_LIMITS.bytes, "Theme") ?? first(checkThemeFileValue(value, new Map(), "standalone", EXPORT_THEME_SCHEMAS));
    case "workflow":
      return size(WORKFLOW_TEMPLATE_LIMITS.bytes, "Workflow") ?? first(checkWorkflowTemplateFileValue(value, undefined, EXPORT_WORKFLOW_SCHEMA));
    case "dashboard": {
      const big = size(DASHBOARD_TEMPLATE_LIMITS.bytes, "dashboard");
      if (big) return big;
      const res = checkDashboardTemplateFileValue(value, undefined, EXPORT_DASHBOARD_SCHEMA, EXPORT_VIEW_SCHEMA);
      return first(res.ok ? refusedOutsidePack(res, Object.values(dashboardTemplateReferences(res.value)).flat(), new Map()) : res);
    }
    case "deck": {
      const big = size(DECK_TEMPLATE_LIMITS.bytes, "deck");
      if (big) return big;
      const res = checkDeckTemplateFileValue(value, undefined, EXPORT_DECK_SCHEMAS, EXPORT_VIEW_SCHEMA);
      return first(res.ok ? refusedOutsidePack(res, Object.values(deckTemplateReferences(res.value)).flat(), new Map()) : res);
    }
  }
}

/** A Rating's Metric document with only the Target end its Polarity fits (as the import keeps it); anything else as it is. */
function ratingOneEnd(doc: unknown): unknown {
  const d = doc as Record<string, unknown> | null;
  if (!d || typeof d !== "object" || d.kind !== "rating") return doc;
  const drop = d.polarity === "lower" ? "targetMin" : d.polarity === "higher" || d.polarity === undefined ? "targetMax" : null;
  if (!drop || !(drop in d)) return doc;
  const rest = { ...d };
  delete rest[drop];
  return rest;
}

/** Whether a record of one Metric's numbers (a value, a target or a projection) would pass the file's checks on its own:
 * its fields against the schema, decimals, moments, and that `period` starts a period of `metricPeriod` as a Workspace
 * whose year starts in month `yearStart` counts them. The first problem in words, or null. Stateless, like
 * `exportDocumentProblem`: a writer calls it to leave a value out and say so instead of failing. */
export function exportNumbersProblem(record: ValueRecord | TargetRecord | ProjectionRecord, metricPeriod: Period, yearStart: number): string | null {
  const problems = checkSchema(WORKSPACE_EXPORT_SCHEMA, record);
  if (problems.length) return `${problems[0].path} ${problems[0].message}`.trim();
  const day = realDay(record.period);
  if (!day) return `“${record.period}” is not a real day between the years ${L.firstYear} and ${L.lastYear}.`;
  if (!startsPeriod(day, metricPeriod, yearStart)) return `“${record.period}” does not start a ${metricPeriod}.`;
  const bad = (v: number | undefined) => v !== undefined && !decimalsOk(v, L.decimals);
  if (record.kind === "target") {
    if (record.min === undefined && record.max === undefined) return "has no end to its Target Range.";
    if (record.min !== undefined && record.max !== undefined && record.min > record.max) return "has a lower end above its upper end.";
    if (bad(record.min) || bad(record.max)) return `has more than ${L.decimals} decimals.`;
    return null;
  }
  if (bad(record.value)) return `has more than ${L.decimals} decimals.`;
  if (record.kind === "value") {
    if (record.recordedAt !== undefined && !realInstant(record.recordedAt)) return "was recorded at a moment outside the years 1900 to 2200.";
    if (record.breakdown?.some((b) => bad(b.value))) return `has a Breakdown with more than ${L.decimals} decimals.`;
    if (record.breakdown && new Set(record.breakdown.map((b) => b.label)).size !== record.breakdown.length) return "has a Breakdown that names a label twice.";
  }
  return null;
}

/** Checks a whole Workspace Export given as text (a small file, a test or a command): every line, then the whole. It
 * stops after 50 problems. For a file that must be streamed, call `WorkspaceExportChecker` line by line instead. */
export function checkWorkspaceExport(text: string): WorkspaceExportCheck {
  if (new TextEncoder().encode(text).length > WORKSPACE_EXPORT_LIMITS.textBytes) return { ok: false, problems: [{ path: "", line: null, message: "The file is larger than a Workspace Export may be." }] };
  const checker = new WorkspaceExportChecker();
  const problems: Problem[] = [];
  const lines = text.replace(/^﻿/, "").split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  for (const raw of lines) {
    const res = checker.line(raw.endsWith("\r") ? raw.slice(0, -1) : raw);
    if (!res.ok) problems.push(...res.problems);
    if (problems.length >= MAX_PROBLEMS) return { ok: false, problems: problems.slice(0, MAX_PROBLEMS) };
  }
  problems.push(...checker.finish());
  if (problems.length) return { ok: false, problems: problems.slice(0, MAX_PROBLEMS) };
  const header = checker.headerRecord!;
  return { ok: true, header, counts: { ...checker.recordCounts }, records: checker.lines };
}
