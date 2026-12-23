// Stored sums of a Hierarchy (GLOSSARY: Hierarchy, Hierarchy Number; spec 0131): the added-up figure of an upper item,
// per number and period, with how many of how many are in. Where the number says so (rollup.ts), an item's own figure
// counts above instead of its sum, and then as complete. The database marks what a value, a decision or a move
// touched; `runHierarchySums` works the marks off, each upper item from the items directly below in the tree of that
// period's month, and `getSums` shows a figure only to someone who may see every part of it. No history is kept.
// Ziffr Business License, see ../../LICENSE.
import { visibleMetricIds } from "@ziffr/core/access";
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { condensedSpans } from "@ziffr/core/condensed-values";
import { db } from "@ziffr/core/db";
import { childrenIn } from "@ziffr/core/hierarchy-access";
import { openRows, sealRow } from "@ziffr/core/sealed-columns";
import type { Metric } from "@ziffr/core/types";
import { personBlockedIn } from "@ziffr/core/user-block";
import { getLatestObservations } from "@ziffr/core/workspace-data";
import { ownCountsAt, rollUpChanges, type RollUpChange } from "./rollup";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const AT_A_TIME = 500;
/** The month a period belongs to, whose tree it is added up in: the month its first day is in. */
const monthOf = (periodStart: string) => `${periodStart.slice(0, 7)}-01`;
/** The most periods one read may ask for. */
export const SUM_PERIODS_MOST = 200;

/** A figure added up from the items below, as one person may see it. */
export type ItemSum = {
  itemId: string;
  periodStart: string;
  /** Null while nothing is in, and while it is not certain to be up to date (`updating`). */
  value: number | null;
  /** Null while `updating`. */
  countIn: number | null;
  countOf: number;
  /** Something below changed and is not worked out yet. */
  updating: boolean;
};

type Place = { hierarchy_id: string; item_id: string; parent_id: string | null; from_month: string; last_month: string | null };
type NumberRow = { id: string; hierarchy_id: string; rule: string; removed_at: string | null };
type Mark = { number_id: string; item_id: string; period_start: string; moved: boolean; parts: boolean; stamp: number };
type Move = { hierarchy_id: string; item_id: string; parent_id: string; from_month: string; last_month: string | null; delta: number; stamp: number };
type Stored = { item_id: string; number_id: string; period_start: string; value: number | null; count_in: number; count_of: number; stale: boolean };
type Tree = { children: Map<string, string[]>; parent: Map<string, string> };
type Months = { from_month: string; last_month: string | null };

/** Every row a query answers, past the database's cap. A failed read throws: a sum from half the parts must not be stored. */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error("The sums could not be read.");
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

const slices = <T>(list: readonly T[], size = AT_A_TIME): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

function treeOf(places: readonly Place[], month: string): Tree {
  const children = childrenIn(places, month);
  const parent = new Map<string, string>();
  for (const [p, list] of children) for (const c of list) parent.set(c, p);
  return { children, parent };
}

/** The items to work out for these changed ones, the deepest first: what stands above each, and the item itself when
 * the tree changed under it. Pure. */
export function toWorkOut(parent: ReadonlyMap<string, string>, marks: readonly { item_id: string; moved: boolean }[]): string[] {
  const out = new Set<string>();
  for (const m of marks) {
    // The walk is bounded by the set: a ring cannot keep it going.
    for (let x = m.moved ? m.item_id : parent.get(m.item_id); x && !out.has(x); x = parent.get(x)) out.add(x);
  }
  const depth = (id: string) => {
    const seen = new Set<string>();
    for (let x = parent.get(id); x && !seen.has(x); x = parent.get(x)) seen.add(x);
    return seen.size;
  };
  return [...out].map((id) => [id, depth(id)] as const).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/** The items at the bottom below this one, or itself when nothing is below it. */
export function bottomItems(tree: Tree, id: string): string[] {
  const out: string[] = [];
  const walk = new Set([id]);
  for (const x of walk) {
    const below = tree.children.get(x);
    if (!below?.length) out.push(x);
    else for (const c of below) walk.add(c);
  }
  return out;
}

/** Whether a month is covered by some of these places differently before and after: where a move changes anything. Pure. */
export function monthChanged(before: readonly Months[], after: readonly Months[], month: string): boolean {
  const covered = (list: readonly Months[]) => list.some((p) => p.from_month <= month && (p.last_month === null || p.last_month >= month));
  return covered(before) !== covered(after);
}

// ---- working the marks off ----

type Ws = { id: string; versions: Map<string, number>; places: Map<string, Place[]>; numbers: Map<string, NumberRow>; cells: Map<string, number>; rollups: Map<string, RollUpChange[]> };
const cellKey = (itemId: string, numberId: string) => `${itemId} ${numberId}`;

async function load(ws: string): Promise<Ws> {
  // Before the places: a change made while they are read gives a newer version, and then nothing is written.
  const versions = await all<{ id: string; tree_version: number }>((a, b) => db().from("hierarchies").select("id, tree_version").eq("workspace_id", ws).order("id").range(a, b));
  const [places, numbers, cells, rollups] = await Promise.all([
    all<Place>((a, b) => db().from("hierarchy_memberships").select("hierarchy_id, item_id, parent_id, from_month, last_month").eq("workspace_id", ws).order("id").range(a, b)),
    all<NumberRow>((a, b) => db().from("hierarchy_numbers").select("id, hierarchy_id, rule, removed_at").eq("workspace_id", ws).order("id").range(a, b)),
    all<{ id: number; hierarchy_item_id: string; hierarchy_number_id: string }>((a, b) => db().from("metrics").select("id, hierarchy_item_id, hierarchy_number_id").eq("workspace_id", ws).not("hierarchy_item_id", "is", null).order("id").range(a, b)),
    rollUpChanges(ws),
  ]);
  const byHierarchy = new Map<string, Place[]>();
  for (const p of places) byHierarchy.set(p.hierarchy_id, [...(byHierarchy.get(p.hierarchy_id) ?? []), p]);
  return { id: ws, versions: new Map(versions.map((h) => [h.id, Number(h.tree_version)])), places: byHierarchy, numbers: new Map(numbers.map((n) => [n.id, n])), cells: new Map(cells.map((c) => [cellKey(c.hierarchy_item_id, c.hierarchy_number_id), c.id])), rollups };
}

/** Changes of the tree become marks: each parent whose places changed, for every period the change covers. Stops at the
 * deadline and answers false: what is marked is taken off the list, the rest waits for the next run. */
async function markMoves(ws: string, deadline: number): Promise<boolean> {
  const moves = await all<Move>((a, b) => db().from("hierarchy_sum_moves").select("*").eq("workspace_id", ws).order("stamp").range(a, b));
  if (!moves.length) return true;
  // Read after the moves, so every item and number they speak of is in it. No tree is needed here.
  const w = await load(ws);
  const pairs = new Map<string, Move[]>();
  for (const m of moves) pairs.set(`${m.parent_id} ${m.item_id}`, [...(pairs.get(`${m.parent_id} ${m.item_id}`) ?? []), m]);
  const periodsOf = new Map<string, string[]>();
  // Real moves, and changes taken back again (or saved unchanged): both are worked out, only the first may drop a sum
  // of condensed values. Written apart, so the second never takes `parts` off a mark that has it.
  type NewMark = { workspace_id: string; number_id: string; item_id: string; period_start: string; moved: boolean; parts?: boolean };
  const real = new Map<string, NewMark>();
  const same = new Map<string, NewMark>();
  const done: number[] = [];
  const flush = async () => {
    for (const rows of slices([...real.values()])) await db().from("hierarchy_sum_marks").upsert(rows, { onConflict: "number_id,item_id,period_start" }).throwOnError();
    for (const rows of slices([...same].filter(([key]) => !real.has(key)).map(([, mark]) => mark))) await db().from("hierarchy_sum_marks").upsert(rows, { onConflict: "number_id,item_id,period_start" }).throwOnError();
    // Only what is still as it was read: a change made meanwhile has a new stamp and stays.
    for (const stamps of slices(done)) await db().from("hierarchy_sum_moves").delete().eq("workspace_id", w.id).in("stamp", stamps).throwOnError();
    real.clear();
    same.clear();
    done.length = 0;
  };
  let left = pairs.size;
  for (const list of pairs.values()) {
    const { hierarchy_id, parent_id, item_id } = list[0];
    const before = list.filter((m) => m.delta < 0);
    const after = list.filter((m) => m.delta > 0);
    for (const n of w.numbers.values()) {
      if (n.hierarchy_id !== hierarchy_id || n.rule !== "added_up" || n.removed_at) continue;
      let stored = periodsOf.get(n.id);
      if (!stored) {
        stored = (await all<string>((a, b) => db().rpc("hierarchy_sum_periods", { p_number: n.id }).range(a, b))).map(String);
        periodsOf.set(n.id, stored);
      }
      const cell = w.cells.get(cellKey(item_id, n.id));
      const own = cell === undefined ? [] : (await all<{ period_start: string }>((a, b) => db().from("observations").select("period_start").eq("workspace_id", w.id).eq("metric_id", cell).order("id").range(a, b))).map((r) => r.period_start);
      for (const period of new Set([...stored, ...own])) {
        const mark = { workspace_id: w.id, number_id: n.id, item_id: parent_id, period_start: period, moved: true };
        const key = `${n.id} ${parent_id} ${period}`;
        if (monthChanged(before, after, monthOf(period))) real.set(key, { ...mark, parts: true });
        // Saved again or moved back: nothing changed, but stale sums are worked out, or confirmed, all the same.
        else if (list.some((m) => monthChanged([m], [], monthOf(period)))) same.set(key, mark);
      }
    }
    done.push(...list.map((m) => m.stamp));
    left -= 1;
    // At least one is finished in every run, however long it takes.
    if (left && Date.now() >= deadline) break;
    if (done.length >= AT_A_TIME) await flush();
  }
  await flush();
  return !left;
}

/** Works out one number for one period, bottom up. Answers how many sums were written or taken away, or null when the
 * tree changed or a period was condensed meanwhile (then nothing is written and the marks stay), or "lost" when the claim is another run's. */
async function workOut(w: Ws, numberId: string, period: string, marks: readonly Mark[], claim: string): Promise<number | null | "lost"> {
  const n = w.numbers.get(numberId);
  if (!n || n.rule !== "added_up" || n.removed_at) return 0;
  const tree = treeOf(w.places.get(n.hierarchy_id) ?? [], monthOf(period));
  const uppers = toWorkOut(tree.parent, marks);
  if (!uppers.length) return 0;
  const due = new Set(uppers);
  // Where the number says so, an upper item's own figure counts above instead of its sum.
  const ownCounts = ownCountsAt(w.rollups.get(numberId) ?? [], period);
  const used = new Map<string, number>(); // item -> the cell whose value counts above
  const stored = new Set<string>();
  for (const u of uppers) {
    for (const c of tree.children.get(u) ?? []) {
      const upper = tree.children.has(c);
      if (upper && !due.has(c)) stored.add(c);
      if (upper && !ownCounts) continue;
      const cell = w.cells.get(cellKey(c, numberId));
      if (cell !== undefined) used.set(c, cell);
    }
  }
  // A skipped item keeps its stored sum: its parts were condensed, so they are no longer there to add.
  const condensedNow = async () => new Set((await condensedSpans(w.id, [...used.values()])).filter((s) => s.period_start <= period && s.period_end >= period).map((s) => s.metric_id));
  const condensed = await condensedNow();
  const skipped = new Set(uppers.filter((u) => (tree.children.get(u) ?? []).some((c) => condensed.has(used.get(c) ?? -1))));
  for (const u of skipped) stored.add(u);

  const value = new Map<number, number>();
  for (const ids of slices([...used.values()])) {
    for (const o of await getLatestObservations(w.id, { metricIds: ids, from: period, to: period })) if (o.period_start === period) value.set(o.metric_id, o.value);
  }
  // Condensed while the values were read: some were already gone. Nothing is written; it is read again.
  const since = await condensedNow();
  if (since.size !== condensed.size || [...since].some((id) => !condensed.has(id))) return null;
  const have = new Map<string, { value: number; countIn: number }>();
  for (const ids of slices([...stored], 100)) {
    const rows = await all<Stored>((a, b) => db().from("hierarchy_sums").select("*").eq("workspace_id", w.id).eq("number_id", numberId).eq("period_start", period).in("item_id", ids).order("id").range(a, b));
    for (const r of (await openRows("hierarchy_sums", w.id, rows)) as Stored[]) {
      if (typeof r.value === "number") have.set(r.item_id, { value: r.value, countIn: r.count_in });
    }
  }

  const write: Record<string, unknown>[] = [];
  const gone: string[] = [];
  // The stored sum of condensed values cannot be worked out again. It stays only while everything marked below it is
  // the condensing itself: a real move, or a change of another part's value or decision, takes it away, or it would
  // keep a part that is gone. An upper item's own cell is in no sum unless its own figure counts above, so otherwise
  // its mark changes nothing.
  const drop = new Set(toWorkOut(tree.parent, marks.filter((m) => m.parts || ((!tree.children.has(m.item_id) || used.has(m.item_id)) && !condensed.has(used.get(m.item_id) ?? -1)))));
  for (const u of uppers) {
    if (skipped.has(u) && !drop.has(u)) continue;
    let total = 0;
    let countIn = 0;
    for (const c of skipped.has(u) ? [] : tree.children.get(u) ?? []) {
      const v = value.get(used.get(c) ?? -1);
      if (tree.children.has(c)) {
        const sum = have.get(c);
        // Own figure where given: it stands for everything below, which so counts as in.
        if (v !== undefined) { total += v; countIn += bottomItems(tree, c).length; }
        else if (sum) { total += sum.value; countIn += sum.countIn; }
      } else if (v !== undefined) { total += v; countIn += 1; }
    }
    if (!countIn) { have.delete(u); gone.push(u); continue; }
    total = Number(total.toPrecision(15));
    have.set(u, { value: total, countIn });
    write.push(await sealRow("hierarchy_sums", w.id, { workspace_id: w.id, item_id: u, number_id: numberId, period_start: period, value: total, count_in: countIn, count_of: bottomItems(tree, u).length }));
  }
  // An item that has nothing below it any more has no sum.
  for (const m of marks) if (m.moved && !tree.children.has(m.item_id) && !gone.includes(m.item_id)) gone.push(m.item_id);
  const { data: written } = await db().rpc("write_hierarchy_sums", {
    p_hierarchy: n.hierarchy_id, p_version: w.versions.get(n.hierarchy_id) ?? 0, p_number: numberId, p_period: period,
    p_rows: write, p_gone: gone, p_keep: [...skipped].filter((u) => !drop.has(u)), p_token: claim,
  }).throwOnError();
  if (written === null) return "lost";
  return written === true ? write.length + gone.length : null;
}

/** Works through one Workspace's marks until none are left or the time is up. */
async function workOff(ws: string, claim: string, deadline: number): Promise<{ sums: number; left: boolean }> {
  let sums = 0;
  for (;;) {
    // The order matters. Changes of the tree are turned into marks first, and the tree is read only afterwards: a move
    // made later stays waiting for the next round instead of being taken off the list by a run that never saw it. The
    // marks are read before the cells and numbers, so none of them is newer than what it is worked out from.
    if (!(await markMoves(ws, deadline))) return { sums, left: true };
    const marks = await all<Mark>((a, b) => db().from("hierarchy_sum_marks").select("number_id, item_id, period_start, moved, parts, stamp").eq("workspace_id", ws).order("stamp").range(a, b));
    if (!marks.length) return { sums, left: false };
    const w = await load(ws);
    const groups = new Map<string, Mark[]>();
    for (const m of marks) {
      const key = `${m.number_id} ${m.period_start}`;
      const list = groups.get(key);
      if (list) list.push(m);
      else groups.set(key, [m]);
    }
    for (const list of groups.values()) {
      const done = await workOut(w, list[0].number_id, list[0].period_start, list, claim);
      // Another run has the Workspace now: it works off what is left.
      if (done === "lost") return { sums, left: true };
      // The tree or the condensed periods moved on: read again.
      if (done === null) break;
      sums += done;
      for (const stamps of slices(list.map((m) => m.stamp))) await db().from("hierarchy_sum_marks").delete().eq("workspace_id", ws).in("stamp", stamps).throwOnError();
      if (Date.now() >= deadline) return { sums, left: true };
    }
    if (Date.now() >= deadline) return { sums, left: true };
  }
}

/** The job: works out what was marked, in every Workspace, within a time budget. What is left waits for the next run.
 * For the clock only: it takes no Actor, shows nothing and returns counts. */
export async function runHierarchySums(budgetMs = 40_000): Promise<{ ran: boolean; workspaces: number; sums: number; failed: number }> {
  const deadline = Date.now() + budgetMs;
  const waiting = await all<string>((a, b) => db().rpc("hierarchy_sum_waiting").range(a, b));
  const out = { ran: false, workspaces: 0, sums: 0, failed: 0 };
  for (const ws of waiting) {
    if (Date.now() >= deadline) break;
    const claim = await db().rpc("claim_hierarchy_sums", { p_workspace: ws, p_seconds: Math.ceil(budgetMs / 1000) + 120 });
    const token = claim.data as string | null;
    if (claim.error || !token) continue;
    try {
      out.sums += (await workOff(ws, token, deadline)).sums;
      out.workspaces += 1;
    } catch (e) {
      // The marks stay, so the next run tries again; one Workspace's trouble does not stop the others.
      console.error("Hierarchy sums could not be worked out", e instanceof Error ? e.message : "unknown");
      out.failed += 1;
    } finally {
      // Only its own claim: one taken over meanwhile is another run's to release.
      await db().from("hierarchy_sum_runs").delete().eq("workspace_id", ws).eq("token", token);
    }
  }
  // False: there was nothing to do, so the clock says nothing.
  out.ran = out.sums > 0 || out.failed > 0;
  return out;
}

// ---- reading ----

/** What is still to do for a number: whether its tree changed, and which items changed in which period. The moves are
 * read BEFORE the marks, never beside them: the job writes the marks of a move before it takes the move off the list, so
 * read in this order one of the two is always seen. */
async function pending(ws: string, hierarchyId: string, numberId: string, periods: readonly string[]) {
  const moves = await db().from("hierarchy_sum_moves").select("stamp").eq("workspace_id", ws).eq("hierarchy_id", hierarchyId).limit(1).throwOnError();
  const moved = await db().from("hierarchy_sum_marks").select("stamp").eq("workspace_id", ws).eq("number_id", numberId).eq("moved", true).limit(1).throwOnError();
  const marks = await all<Mark>((a, b) => db().from("hierarchy_sum_marks").select("number_id, item_id, period_start, moved, parts, stamp").eq("workspace_id", ws).eq("number_id", numberId).in("period_start", [...periods]).order("stamp").range(a, b));
  return { treeChanged: Boolean(moves.data?.length || moved.data?.length), marks };
}

async function versionOf(ws: string, hierarchyId: string): Promise<number> {
  const { data } = await db().from("hierarchies").select("tree_version").eq("workspace_id", ws).eq("id", hierarchyId).single().throwOnError();
  return Number((data as { tree_version: number }).tree_version);
}

/** Everything below an item, upper items included. */
function allBelow(tree: ReturnType<typeof treeOf>, id: string): string[] {
  const out = new Set(tree.children.get(id) ?? []);
  for (const x of out) for (const c of tree.children.get(x) ?? []) out.add(c);
  return [...out];
}

/** The added-up figures of these items for one number, per period. An item with nothing below it in a period has no sum
 * and is left out; so is every figure with a part the person may not see, in the tree of that period's month. Where own
 * figures count above, those of the items between are parts too. */
export async function getSums(actor: Actor, ask: { numberId: string; itemIds: readonly string[]; periodStarts: readonly string[] }): Promise<ItemSum[]> {
  const ws = actor.workspaceId;
  const person = actor.personId;
  if (!ws || !person || actor.key || actor.viaKey) throw new Forbidden("Sign in to see a Hierarchy.");
  const { data: member } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", person).maybeSingle().throwOnError();
  if (!member || (await personBlockedIn(person, ws))) throw new Forbidden("You are not in this Workspace.");
  return sumsSeenBy(ws, person, ask);
}

/** `getSums` for a person already checked to be in the Workspace (by this file or `who`): not for callers outside this
 * package, which would skip that check. */
export async function sumsSeenBy(ws: string, person: string, ask: { numberId: string; itemIds: readonly string[]; periodStarts: readonly string[] }): Promise<ItemSum[]> {
  const itemIds = [...new Set(ask.itemIds)].filter((id) => UUID.test(id)).slice(0, 1000);
  const periods = [...new Set(ask.periodStarts)].filter((d) => DAY.test(d) && !Number.isNaN(Date.parse(d))).slice(0, SUM_PERIODS_MOST);
  if (!UUID.test(ask.numberId) || !itemIds.length || !periods.length) return [];
  const { data: number } = await db().from("hierarchy_numbers").select("id, hierarchy_id, rule, removed_at").eq("workspace_id", ws).eq("id", ask.numberId).maybeSingle().throwOnError();
  const n = number as NumberRow | null;
  if (!n || n.rule !== "added_up" || n.removed_at) return [];

  // The order matters: with no change of the tree waiting before the sums are read, and the same version afterwards,
  // every stored figure was added up in the tree the parts are checked in.
  const version = await versionOf(ws, n.hierarchy_id);
  const places = await all<Place>((a, b) => db().from("hierarchy_memberships").select("hierarchy_id, item_id, parent_id, from_month, last_month").eq("workspace_id", ws).eq("hierarchy_id", n.hierarchy_id).order("id").range(a, b));
  const changes = (await rollUpChanges(ws, [n.id])).get(n.id) ?? [];
  const before = await pending(ws, n.hierarchy_id, n.id, periods);
  const rows: Stored[] = [];
  for (const ids of slices(itemIds, 100)) {
    rows.push(...await all<Stored>((a, b) => db().from("hierarchy_sums").select("*").eq("workspace_id", ws).eq("number_id", n.id).in("item_id", ids).in("period_start", periods).order("id").range(a, b)));
  }
  const treeChanged = before.treeChanged || (await versionOf(ws, n.hierarchy_id)) !== version;

  // Which parts each figure has, and whether all of them may be seen.
  const trees = new Map<string, Tree>();
  const wanted: { itemId: string; periodStart: string; bottom: number; parts: string[]; tree: Tree }[] = [];
  for (const periodStart of periods) {
    const month = monthOf(periodStart);
    const tree = trees.get(month) ?? treeOf(places, month);
    trees.set(month, tree);
    for (const itemId of itemIds) {
      if (!tree.children.has(itemId)) continue;
      const bottom = bottomItems(tree, itemId);
      // An own figure that counts above must be one the person may see, or the sum would give it away.
      wanted.push({ itemId, periodStart, bottom: bottom.length, parts: ownCountsAt(changes, periodStart) ? allBelow(tree, itemId) : bottom, tree });
    }
  }
  if (!wanted.length) return [];
  const cells = await all<Metric & { hierarchy_item_id: string }>((a, b) => db().from("metrics").select("*").eq("workspace_id", ws).eq("hierarchy_number_id", n.id).order("id").range(a, b));
  const parts = new Set(wanted.flatMap((x) => x.parts));
  const partCells = cells.filter((c) => parts.has(c.hierarchy_item_id));
  const visible = await visibleMetricIds(ws, person, partCells);
  const cellOf = new Map(partCells.map((c) => [c.hierarchy_item_id, c.id]));
  const allowed = wanted.filter((x) => x.parts.every((p) => visible.has(cellOf.get(p) ?? -1)));
  if (!allowed.length) return [];

  // A stored figure is shown only when it is certain: nothing it is added from is waiting to be worked out.
  const sums = new Map<string, Stored>();
  if (!treeChanged) for (const r of (await openRows("hierarchy_sums", ws, rows)) as Stored[]) sums.set(`${r.item_id} ${r.period_start}`, r);
  const stale = new Map<string, Set<string>>();
  return allowed.map(({ itemId, periodStart, bottom, tree }) => {
    let changed = stale.get(periodStart);
    if (!changed) stale.set(periodStart, (changed = new Set(toWorkOut(tree.parent, before.marks.filter((m) => m.period_start === periodStart)))));
    const stored = sums.get(`${itemId} ${periodStart}`);
    const updating = treeChanged || changed.has(itemId) || Boolean(stored?.stale);
    const sum = updating ? undefined : stored;
    const shown = typeof sum?.value === "number" ? sum : undefined;
    return { itemId, periodStart, value: shown?.value ?? null, countIn: updating ? null : shown?.count_in ?? 0, countOf: bottom, updating };
  });
}

/** Whether everything below an item is added up and in, for the timing of a question and no more: it takes no Actor and
 * returns no figure. False while the item's sum is waiting to be worked out. */
export async function allBelowIn(ws: string, hierarchyId: string, numberId: string, itemId: string, periodStart: string, places: readonly Place[]): Promise<boolean> {
  const tree = treeOf(places, monthOf(periodStart));
  const before = await pending(ws, hierarchyId, numberId, [periodStart]);
  if (before.treeChanged || toWorkOut(tree.parent, before.marks).includes(itemId)) return false;
  const { data } = await db().from("hierarchy_sums").select("count_in, stale").eq("workspace_id", ws).eq("number_id", numberId).eq("item_id", itemId).eq("period_start", periodStart).maybeSingle().throwOnError();
  const row = data as { count_in: number; stale: boolean | null } | null;
  return Boolean(row && !row.stale && row.count_in >= bottomItems(tree, itemId).length);
}
