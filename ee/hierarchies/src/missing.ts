// What is missing below a Hierarchy Item (GLOSSARY: Hierarchy, Hierarchy Item, Due Date, Submitter; spec 0131): the cells
// behind "231 of 250 in", with the path, who is asked, when it was due, and Remind. A list is given only where the count
// is: the person sees every part below the item and an item directly below it, so nothing here names what they may not see. A value waiting for
// approval or rejected is in no sum and is listed, saying which; never the value itself. Ziffr Business License, see ../../LICENSE.
import { peopleFor, visibleMetricIds } from "@ziffr/core/access";
import { assertScope, Forbidden, Refused, type Actor, type KeyActor } from "@ziffr/core/actor";
import { condensedSpans } from "@ziffr/core/condensed-values";
import { db } from "@ziffr/core/db";
import { refuseInDemo } from "@ziffr/core/demo";
import { feedIdsAmong } from "@ziffr/core/feed-people";
import { childrenIn } from "@ziffr/core/hierarchy-access";
import { remindSubmitters } from "@ziffr/core/remind-again";
import { askedOnMetrics, dueDays } from "@ziffr/core/schedule";
import { openNames } from "@ziffr/core/sealed-columns";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { getLatestObservations } from "@ziffr/core/workspace-data";
import { ownCountsAt, rollUpChanges } from "./rollup";
import { bottomItems } from "./sums";
import { cellsOfItems, ITEM_NOT_FOUND, memberOf, namesOf, placesOf, who, type Who } from "./table";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Ids are asked for this many at a time, to stay within an address's length. */
const AT_A_TIME = 100;

/** One cell below an item with no value in the period. */
export type MissingCell = {
  itemId: string;
  /** The names from directly below the current item down to the cell's item. */
  path: string[];
  /** Who is asked, by name; a Guest reads "Someone" for anyone else. Empty when a Feed sends it or nobody is asked. */
  who: string[];
  sentBy: "people" | "feed" | "nobody";
  /** The Due Date; null when nobody is asked. */
  due: string | null;
  /** A value is there, but in no sum. */
  held: "waiting" | "rejected" | null;
  /** The value is due, still owed, and this person may remind for it. */
  canRemind: boolean;
};
/** The missing cells below one item, for one number and period. */
export type Missing = { countOf: number; cells: MissingCell[] };

type Ask = { itemId: string; numberId: string; period: string };
type Token = { metric_id: number; submitter_id: string };

const chunks = <T>(list: readonly T[]) => Array.from({ length: Math.ceil(list.length / AT_A_TIME) }, (_, i) => list.slice(i * AT_A_TIME, (i + 1) * AT_A_TIME));
const asks = (ask: Ask) => UUID.test(ask.itemId) && UUID.test(ask.numberId) && DAY.test(ask.period) && !Number.isNaN(Date.parse(ask.period));
/** The ordinary rule for reminding (the Overdue board's): the cell's Metric Owner, an Admin or an Owner; never a Guest. */
const mayRemind = (actor: Asker, admin: boolean, cell: { owner_id: string }) => actor.role !== "guest" && (admin || cell.owner_id === actor.personId);

/** Who the list is made for: a person, or the person behind a key. */
type Asker = Pick<Actor, "workspaceId" | "personId" | "role">;

/** The number of a Hierarchy this Workspace adds up, or null. */
async function addedUpNumber(ws: string, numberId: string): Promise<{ hierarchy_id: string } | null> {
  const { data } = await db().from("hierarchy_numbers").select("hierarchy_id, rule").eq("workspace_id", ws).eq("id", numberId).is("removed_at", null).maybeSingle().throwOnError();
  return data && data.rule === "added_up" ? { hierarchy_id: data.hierarchy_id as string } : null;
}

/** The missing cells below an item, or null where the count is not shown: nothing is below, the number is not added up,
 * or some part is out of this person's sight. `now` is for tests. */
export async function getMissing(actor: Actor, ask: Ask, now = new Date()): Promise<Missing | null> {
  return missingFor(await who(actor), actor, ask, now);
}

/** The same list for a read with the scope `metrics:read` (Ask Ziffr), with the sight of the person the key was made by; nothing can be changed with it. */
export async function readMissingWithKey(actor: Actor | KeyActor, ask: Ask, now = new Date()): Promise<Missing | null> {
  assertScope(actor, "metrics:read");
  return missingFor(await memberOf(actor.workspaceId, actor.personId), actor, ask, now);
}

async function missingFor(me: Who, actor: Asker, ask: Ask, now: Date): Promise<Missing | null> {
  if (!asks(ask)) return null;
  const n = await addedUpNumber(me.ws, ask.numberId);
  if (!n) return null;
  const places = await placesOf(me.ws, n.hierarchy_id);
  const children = childrenIn(places, `${ask.period.slice(0, 7)}-01`);
  if (!children.has(ask.itemId)) return null;
  const tree = { children, parent: new Map([...children].flatMap(([p, list]) => list.map((c) => [c, p] as const))) };
  const leaves = bottomItems(tree, ask.itemId);
  // The items between this one and the bottom, for the paths.
  const between = new Set<string>();
  for (const leaf of leaves) for (let x = tree.parent.get(leaf); x && x !== ask.itemId && !between.has(x); x = tree.parent.get(x)) between.add(x);

  const all = await cellsOfItems(me.ws, [...leaves, ...between]);
  const visible = await visibleMetricIds(me.ws, me.person, all);
  // As the table does (hasBelow): who sees no item directly below is not told that anything is below.
  const direct = new Set(children.get(ask.itemId));
  if (!me.admin && !all.some((c) => direct.has(c.hierarchy_item_id) && visible.has(c.id))) return null;
  const cells = all.filter((c) => c.hierarchy_number_id === ask.numberId);
  const cellOf = new Map(cells.map((c) => [c.hierarchy_item_id, c]));
  // The same rule as the sum's own: every part, or nothing at all. Where own figures count above, those of the items
  // between are parts too.
  const ownCounts = ownCountsAt((await rollUpChanges(me.ws, [ask.numberId])).get(ask.numberId) ?? [], ask.period);
  const needed = ownCounts ? [...leaves, ...between] : leaves;
  if (!needed.every((id) => visible.has(cellOf.get(id)?.id ?? -1))) return null;
  const parts = leaves.map((leaf) => cellOf.get(leaf)!);

  const ids = needed.map((id) => cellOf.get(id)!.id);
  const [values, condensed] = await Promise.all([
    Promise.all(chunks(ids).map((some) => getLatestObservations(me.ws, { metricIds: some, from: ask.period, to: ask.period }))),
    condensedSpans(me.ws, ids),
  ]);
  const done = new Set(values.flat().filter((o) => o.period_start === ask.period).map((o) => o.metric_id));
  // Condensed values are no longer there to read: their periods are long closed and not listed.
  for (const s of condensed) if (s.period_start <= ask.period && s.period_end >= ask.period) done.add(s.metric_id);
  // An own figure that counts above stands for everything below its item: nothing there is missing from this count.
  const covered = (leaf: string) => {
    for (let x = tree.parent.get(leaf); ownCounts && x && x !== ask.itemId; x = tree.parent.get(x)) if (done.has(cellOf.get(x)!.id)) return true;
    return false;
  };
  const missing = parts.filter((c) => !done.has(c.id) && !covered(c.hierarchy_item_id));
  if (!missing.length) return { countOf: leaves.length, cells: [] };

  const missingIds = missing.map((c) => c.id);
  const [tokens, states, due, asked, today] = await Promise.all([
    Promise.all(chunks(missingIds).map(async (some) => ((await db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", me.ws).in("metric_id", some).is("stands_in_for", null).order("id").throwOnError()).data ?? []) as Token[])),
    Promise.all(chunks(missingIds).map(async (some) => ((await db().from("period_states").select("metric_id, state, rejected").in("metric_id", some).eq("period_start", ask.period).throwOnError()).data ?? []) as { metric_id: number; state: string; rejected: boolean }[])),
    dueDays(me.ws, missing, ask.period, now),
    askedOnMetrics(me.ws, new Map(missing.map((c) => [c.id, c])), 1, now),
    workspaceToday(me.ws, now),
  ]);
  const held = tokens.flat();
  const submitters = [...new Set(held.map((t) => t.submitter_id))];
  const [feeds, names, mayName, itemNames] = await Promise.all([
    feedIdsAmong(submitters),
    Promise.all(chunks(submitters).map(async (some) => openNames(me.ws, (await db().from("profiles").select("id, name").in("id", some).throwOnError()).data))),
    peopleFor(actor),
    namesOf(me.ws, [...leaves, ...between]),
  ]);
  const nameOf = new Map(names.flat().map((p) => [p.id as string, String(p.name ?? "")]));
  // A Guest sees nobody but themselves (peopleFor).
  const nameable = actor.role === "guest" ? new Set(mayName.map((p) => p.id)) : null;
  const sees = new Set(cells.filter((c) => visible.has(c.id)).map((c) => c.hierarchy_item_id));
  const stateOf = new Map(states.flat().map((s) => [s.metric_id, s.rejected ? ("rejected" as const) : s.state === "approval" ? ("waiting" as const) : null]));
  const owed = new Set(asked.asked.filter((a) => a.start === ask.period && a.due <= today).map((a) => a.m.id));

  const out = missing.map((cell): MissingCell => {
    const path: string[] = [];
    for (let x: string | undefined = cell.hierarchy_item_id; x && x !== ask.itemId; x = tree.parent.get(x)) path.unshift(me.admin || sees.has(x) ? (itemNames.get(x) ?? "…") : "…");
    const tokensOf = cell.archived_at || cell.formula ? [] : held.filter((t) => t.metric_id === cell.id);
    const people = tokensOf.filter((t) => !feeds.has(t.submitter_id));
    const sentBy = people.length ? "people" : tokensOf.length ? "feed" : "nobody";
    return {
      itemId: cell.hierarchy_item_id,
      path,
      who: people.map((t) => (nameable && !nameable.has(t.submitter_id) ? "Someone" : nameOf.get(t.submitter_id) || "A colleague")),
      sentBy,
      due: sentBy === "nobody" ? null : (due.get(cell.id) ?? null),
      held: stateOf.get(cell.id) ?? null,
      canRemind: owed.has(cell.id) && mayRemind(actor, me.admin, cell),
    };
  });
  return { countOf: leaves.length, cells: out.sort((a, b) => a.path.join(" / ").localeCompare(b.path.join(" / "))) };
}

/** Reminds those who still owe one cell's value for the period. Who is reminded is worked out here, never taken from the
 * browser; a cell the person may not see is answered like one that does not exist. Returns how many were sent to. */
export async function remindMissing(actor: Actor, ask: Ask, now = new Date()): Promise<{ asked: number }> {
  refuseInDemo(actor);
  const me = await who(actor);
  if (!asks(ask)) throw new Refused(ITEM_NOT_FOUND);
  const [cell] = (await cellsOfItems(me.ws, [ask.itemId])).filter((c) => c.hierarchy_number_id === ask.numberId);
  if (!cell || !(await visibleMetricIds(me.ws, me.person, [cell])).has(cell.id) || !(await addedUpNumber(me.ws, ask.numberId))) throw new Refused(ITEM_NOT_FOUND);
  if (!mayRemind(actor, me.admin, cell)) throw new Forbidden("Only the cell's owner or an Admin can remind.");
  if (cell.archived_at) return { asked: 0 };
  const [{ asked }, today] = await Promise.all([askedOnMetrics(me.ws, new Map([[cell.id, cell]]), 1, now), workspaceToday(me.ws, now)]);
  const due = asked.filter((a) => a.start === ask.period && a.due <= today);
  if (!due.length) return { asked: 0 };
  return { asked: await remindSubmitters(actor, { metricId: cell.id, start: ask.period, submitterIds: due.map((a) => a.t.submitter_id), dueDay: due[0].due, at: now }) };
}
