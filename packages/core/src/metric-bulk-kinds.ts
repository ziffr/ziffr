// The kinds of change that many Metrics can take at once (GLOSSARY: Metric, Tag, Archived Metric; spec 0138). Each kind is
// one entry of CHANGE_KINDS: what it would do to one Metric, doing it through the SAME core operation the Metric page calls
// (so it grants nobody anything), and putting it back. The batch itself (ids, visibility, Undo and Redo, the Audit Log
// number) is metric-bulk.ts; a new kind needs only an entry here and its fields in the sheet.
import { Refused, type Actor } from "./actor";
import { archivableMetric, archiveMetric, cellsOfRemovedNumbers, REMOVED_NUMBER_CELL, restoreMetric } from "./archived-metrics";
import { cleanTagNames, tagKey, TAGS_PER_METRIC } from "./tag-names";
import { tagSight } from "./tag-sight";
import { addMetricTags, mayTag, removeMetricTags } from "./tags";
import type { Metric } from "./types";

/** What a change would do to one Metric. */
export type ChangePlan = { outcome: "change" } | { outcome: "already" } | { outcome: "cannot"; reason: string };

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
  /** False when the Metric changed since, and was therefore left alone. */
  undo(actor: Actor, context: Context, metric: Metric, record: Record): Promise<boolean>;
  /** Null when the Metric changed since; otherwise the record of what was done again. */
  redo(actor: Actor, context: Context, metric: Metric, record: Record): Promise<Record | null>;
  /** What the sheet shows of the chosen Metrics before anything is picked; only what the actor sees. */
  describe?(actor: Actor, context: Context, metrics: Metric[]): unknown;
};

const kind = <I, C, R>(k: ChangeKind<I, C, R>) => k;

/** The Tags of the chosen Metrics, as tag-sight gives them to this actor. */
type TagContext = Awaited<ReturnType<typeof tagSight>>;
type TagInput = { mode: "add" | "remove"; names: string[] };
type TagRecord = { mode: "add" | "remove"; names: string[] };

const onMetric = (context: TagContext, m: Metric) => context.namesByMetric.get(m.id) ?? [];
const among = (names: readonly string[], others: readonly string[]) => {
  const keys = new Set(others.map(tagKey));
  return names.filter((n) => keys.has(tagKey(n)));
};

const tags = kind<TagInput, TagContext, TagRecord>({
  parse(input) {
    const i = input as { mode?: unknown; names?: unknown } | null;
    if (i?.mode !== "add" && i?.mode !== "remove") throw new Refused("Say whether to add or remove.");
    const cleaned = cleanTagNames(i.names);
    if ("error" in cleaned) throw new Refused(cleaned.error);
    if (!cleaned.names.length) throw new Refused("Name at least one Tag.");
    return { mode: i.mode, names: cleaned.names };
  },
  load: async (actor, metrics) => tagSight(actor, { metrics, seen: new Set(metrics.map((m) => m.id)) }),
  async plan(actor, context, m, { mode, names }) {
    if (!(await mayTag(actor, m.id))) return { outcome: "cannot", reason: "Only the Metric's owner and its Editors change its Tags." };
    const have = onMetric(context, m);
    const hit = among(names, have).length;
    if (mode === "remove") return { outcome: hit ? "change" : "already" };
    if (hit === names.length) return { outcome: "already" };
    if (have.length + names.length - hit > TAGS_PER_METRIC) return { outcome: "cannot", reason: `A Metric has at most ${TAGS_PER_METRIC} Tags.` };
    return { outcome: "change" };
  },
  async apply(actor, context, m, { mode, names }) {
    const have = onMetric(context, m);
    if (mode === "remove") {
      const gone = among(have, names);
      await removeMetricTags(actor, m.id, gone);
      return { mode, names: gone };
    }
    const already = new Set(have.map(tagKey));
    const now = await addMetricTags(actor, m.id, names);
    return { mode, names: among(now, names.filter((n) => !already.has(tagKey(n)))) };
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

/** Archive or restore, as the Metric page does it: the same right for both. */
async function mayArchive(actor: Actor, m: Metric): Promise<ChangePlan | null> {
  try {
    await archivableMetric(actor, m.id);
    return null;
  } catch (e) {
    if (!(e instanceof Error) || e.name !== "Forbidden") throw e;
    return { outcome: "cannot", reason: "Only Owners, Admins and the Metric's owner archive it or bring it back." };
  }
}

/** The archived_at the Archive wrote, so that Undo leaves alone what was brought back and archived again since. */
type ArchiveRecord = { at: string };

async function archivedAt(actor: Actor, id: number): Promise<string> {
  const m = await archivableMetric(actor, id);
  return String(m.archived_at);
}

const archive: ChangeKind<null, null, ArchiveRecord> = {
  parse: () => null,
  load: async () => null,
  async plan(actor, _c, m) {
    return (await mayArchive(actor, m)) ?? { outcome: m.archived_at ? "already" : "change" };
  },
  async apply(actor, _c, m) {
    if (!(await archiveMetric(actor, m.id)).archived) return null;
    return { at: await archivedAt(actor, m.id) };
  },
  async undo(actor, _c, m, record) {
    if (!m.archived_at || (await archivedAt(actor, m.id)) !== record.at) return false;
    return (await restoreMetric(actor, m.id)).restored;
  },
  async redo(actor, c, m) {
    return m.archived_at ? null : archive.apply(actor, c, m, null);
  },
};

/** Restore needs to remember nothing. */
type NoRecord = { [key: string]: never };

const restore: ChangeKind<null, Set<number>, NoRecord> = {
  parse: () => null,
  load: (actor, metrics) => cellsOfRemovedNumbers(actor.workspaceId, metrics.map((m) => m.id)),
  async plan(actor, removed, m) {
    const no = await mayArchive(actor, m);
    if (no) return no;
    if (!m.archived_at) return { outcome: "already" };
    return removed.has(m.id) ? { outcome: "cannot", reason: REMOVED_NUMBER_CELL } : { outcome: "change" };
  },
  async apply(actor, _c, m) {
    return (await restoreMetric(actor, m.id)).restored ? {} : null;
  },
  async undo(actor, _c, m) {
    return !m.archived_at && (await archiveMetric(actor, m.id)).archived;
  },
  async redo(actor, c, m) {
    return m.archived_at ? restore.apply(actor, c, m, null) : null;
  },
};

/** The registry: every change that can be made to many Metrics. */
export const CHANGE_KINDS = { tags, archive, restore } as const;
/** One of the registry's keys. */
export type ChangeKindName = keyof typeof CHANGE_KINDS;
