// The kinds of change that many Metrics can take at once (GLOSSARY: Metric, Tag, Archived Metric; spec 0138). Each kind is
// one entry of CHANGE_KINDS: what it would do to one Metric, doing it through the SAME core operation the Metric page calls
// (so it grants nobody anything), and putting it back. The batch itself (ids, visibility, Undo and Redo, the Audit Log
// number) is metric-bulk.ts; a new kind needs only an entry here and its fields in the sheet.
import { Refused, type Actor } from "./actor";
import { getShares } from "./access";
import { archiveMetric, cellsOfRemovedNumbers, mayArchiveSeen, NOT_TO_ARCHIVE, REMOVED_NUMBER_CELL, restoreMetric } from "./archived-metrics";
import { db } from "./db";
import { NUMBER_KINDS } from "./metric-bulk-numbers";
import { PEOPLE_KINDS } from "./metric-bulk-people";
import { PROCESS_KINDS } from "./metric-bulk-process";
import type { RetentionPreview } from "./retention-setting";
import { cleanTagNames, tagKey, TAGS_PER_METRIC } from "./tag-names";
import { tagSight } from "./tag-sight";
import { addMetricTags, changeMetricTagsReporting, removeMetricTags } from "./tags";
import type { Metric } from "./types";

/** What a change would do to one Metric. */
export type ChangePlan = ({ outcome: "change"; /** A new owner who does not see the Metric yet. */ unseen?: true } | { outcome: "already" } | { outcome: "cannot"; reason: string }) & {
  /** This Metric needs the one yes before it changes. */ ask?: boolean;
  /** A line of what would happen to it. */ note?: string;
  /** The fingerprint of what the person was shown, sent back with Apply. */ shown?: string;
  /** For a Retention: everything it would remove, in counts. */ preview?: RetentionPreview;
};

/**
 * One kind of change. `Input` is what the sheet's fields send (checked by `parse`), `Context` is read once for all the chosen
 * Metrics, `Record` is what one Metric was changed by (plain JSON; it is stored sealed). The Metrics passed in are only ones
 * the actor sees. `apply`, `undo` and `redo` call the single core operation, which decides again who may.
 */
export type ChangeKind<Input, Context, Record> = {
  /** Validates the untrusted input; throws Refused with words. */
  parse(input: unknown): Input;
  load(actor: Actor, metrics: Metric[]): Promise<Context>;
  plan(actor: Actor, context: Context, metric: Metric, input: Input): Promise<ChangePlan>;
  /** Only called for a Metric whose plan is "change". Null when it turned out there was nothing to change. */
  apply(actor: Actor, context: Context, metric: Metric, input: Input): Promise<Record | null>;
  /** After `apply` failed unexpectedly: what it changed all the same, from the Metric read again (`now`); null for nothing. */
  found(actor: Actor, context: Context, before: Metric, now: Metric, input: Input): Promise<Record | null>;
  /** False when the Metric changed since, and was therefore left alone; a note when it was put back but something is left to do. */
  undo(actor: Actor, context: Context, metric: Metric, record: Record): Promise<boolean | { note: string }>;
  /** Null when the Metric changed since; otherwise the record of what was done again. */
  redo(actor: Actor, context: Context, metric: Metric, record: Record): Promise<Record | null>;
  /** What the sheet shows of the chosen Metrics before anything is picked; only what the actor sees. */
  describe?(actor: Actor, context: Context, metrics: Metric[]): unknown;
  /** After an Apply: sends what goes once for the whole batch, from what `apply` collected in the context or from the
   * Metrics it changed; may answer with words for the result. */
  finish?(actor: Actor, context: Context, changed: { id: number; record: Record }[]): Promise<string | void>;
};

const kind = <I, C, R>(k: ChangeKind<I, C, R>) => k;

/** The Tags of the chosen Metrics, as tag-sight gives them to this actor. */
type TagContext = Awaited<ReturnType<typeof tagSight>> & { editorOf: Set<number> };
type TagInput = { mode: "add" | "remove"; names: string[] };
type TagRecord = { mode: "add" | "remove"; names: string[] };

const onMetric = (context: TagContext, m: Metric) => context.namesByMetric.get(m.id) ?? [];
const among = (names: readonly string[], others: readonly string[]) => {
  const keys = new Set(others.map(tagKey));
  return names.filter((n) => keys.has(tagKey(n)));
};

const tags: ChangeKind<TagInput, TagContext, TagRecord> = kind<TagInput, TagContext, TagRecord>({
  parse(input) {
    const i = input as { mode?: unknown; names?: unknown } | null;
    if (i?.mode !== "add" && i?.mode !== "remove") throw new Refused("Say whether to add or remove.");
    const cleaned = cleanTagNames(i.names);
    if ("error" in cleaned) throw new Refused(cleaned.error);
    if (!cleaned.names.length) throw new Refused("Name at least one Tag.");
    return { mode: i.mode, names: cleaned.names };
  },
  async load(actor, metrics) {
    const [sight, shares] = await Promise.all([tagSight(actor, { metrics, seen: new Set(metrics.map((m) => m.id)) }), getShares(actor.workspaceId, false, actor.personId)]);
    const editorOf = new Set(shares.filter((s) => s.workspace_id === actor.workspaceId && s.object_type === "metric" && s.user_id === actor.personId && s.role === "editor").map((s) => s.object_id));
    return { ...sight, editorOf };
  },
  async plan(actor, context, m, { mode, names }) {
    // For the preview only; the Tag operation decides again.
    if (m.owner_id !== actor.personId && !context.editorOf.has(m.id)) return { outcome: "cannot", reason: "Only the Metric's owner and its Editors change its Tags." };
    const have = onMetric(context, m);
    const hit = among(names, have).length;
    if (mode === "remove") return { outcome: hit ? "change" : "already" };
    if (hit === names.length) return { outcome: "already" };
    if (have.length + names.length - hit > TAGS_PER_METRIC) return { outcome: "cannot", reason: `A Metric has at most ${TAGS_PER_METRIC} Tags.` };
    return { outcome: "change" };
  },
  async apply(actor, _context, m, { mode, names }) {
    const did = await changeMetricTagsReporting(actor, m.id, mode, names);
    const changed = mode === "add" ? did.added : did.removed;
    return changed.length ? { mode, names: changed } : null;
  },
  async found(actor, context, before, now, { mode, names }) {
    const then = onMetric(context, before);
    const there = onMetric(await tags.load(actor, [now]), now);
    const had = new Set((mode === "add" ? then : there).map(tagKey));
    const changed = among(mode === "add" ? there : then, names).filter((n) => !had.has(tagKey(n)));
    return changed.length ? { mode, names: changed } : null;
  },
  async undo(actor, context, m, { mode, names }) {
    // Unchanged since: what was added is all still there, what was removed is all still gone.
    const still = among(names, onMetric(context, m)).length;
    if (mode === "add" ? still !== names.length : still !== 0) return false;
    await (mode === "add" ? removeMetricTags : addMetricTags)(actor, m.id, names);
    return true;
  },
  async redo(actor, context, m, record) {
    const there = among(record.names, onMetric(context, m)).length;
    if (record.mode === "add" ? there !== 0 : there !== record.names.length) return null;
    await (record.mode === "add" ? addMetricTags : removeMetricTags)(actor, m.id, record.names);
    return record;
  },
  describe(_actor, context, metrics) {
    const counts = new Map<string, number>();
    for (const m of metrics) for (const n of onMetric(context, m)) counts.set(n, (counts.get(n) ?? 0) + 1);
    return { on: [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => tagKey(a.name).localeCompare(tagKey(b.name))), all: context.tags.map((t) => t.name) };
  },
});

/** Archive or restore, as the Metric page does it: the same right for both. Decided from the Metric already loaded. */
const mayArchive = (actor: Actor, m: Metric): ChangePlan | null => (mayArchiveSeen(actor, m) ? null : { outcome: "cannot", reason: NOT_TO_ARCHIVE });

/** The archived_at the Archive wrote, so that Undo leaves alone what was brought back and archived again since. */
type ArchiveRecord = { at: string };

const archive: ChangeKind<null, null, ArchiveRecord> = {
  parse: () => null,
  load: async () => null,
  async plan(actor, _c, m) {
    return mayArchive(actor, m) ?? { outcome: m.archived_at ? "already" : "change" };
  },
  async apply(actor, _c, m) {
    const { at } = await archiveMetric(actor, m.id);
    return at ? { at } : null;
  },
  async found(_actor, _c, before, now) {
    return !before.archived_at && now.archived_at ? { at: now.archived_at } : null;
  },
  async undo(actor, _c, m, record) {
    if (m.archived_at !== record.at) return false;
    return (await restoreMetric(actor, m.id)).restored;
  },
  async redo(actor, c, m) {
    return m.archived_at ? null : archive.apply(actor, c, m, null);
  },
};

/** The Metric's latest Version as the Restore left it: any later change makes a new one, and Undo then leaves it alone. */
type RestoreRecord = { version: number };

async function latestVersion(metricId: number): Promise<number> {
  const { data, error } = await db().from("versions").select("version").eq("object_type", "metric").eq("object_id", metricId).order("version", { ascending: false }).limit(1);
  if (error) throw new Error("The Metric's history could not be read.");
  return Number(data?.[0]?.version ?? 0);
}

const restore: ChangeKind<null, Set<number>, RestoreRecord> = {
  parse: () => null,
  load: (actor, metrics) => cellsOfRemovedNumbers(actor.workspaceId, metrics.map((m) => m.id)),
  async plan(actor, removed, m) {
    const no = mayArchive(actor, m);
    if (no) return no;
    if (!m.archived_at) return { outcome: "already" };
    return removed.has(m.id) ? { outcome: "cannot", reason: REMOVED_NUMBER_CELL } : { outcome: "change" };
  },
  async apply(actor, _c, m) {
    return (await restoreMetric(actor, m.id)).restored ? { version: await latestVersion(m.id) } : null;
  },
  async found(_actor, _c, before, now) {
    return before.archived_at && !now.archived_at ? { version: await latestVersion(now.id) } : null;
  },
  async undo(actor, _c, m, record) {
    if (m.archived_at || (await latestVersion(m.id)) !== record.version) return false;
    return (await archiveMetric(actor, m.id)).archived;
  },
  async redo(actor, c, m) {
    return m.archived_at ? restore.apply(actor, c, m, null) : null;
  },
};

/** The registry: every change that can be made to many Metrics. */
export const CHANGE_KINDS = { tags, archive, restore, ...PEOPLE_KINDS, ...PROCESS_KINDS, ...NUMBER_KINDS } as const;
/** One of the registry's keys. */
export type ChangeKindName = keyof typeof CHANGE_KINDS;
