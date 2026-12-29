// Removing an item from a Pack Draft (spec 0073; GLOSSARY: Pack Draft, Pack): the item goes, with the Metrics and View
// Designs only it needed, and the rest of the Pack stays as it is. What would go is shown first and only that is saved;
// a result that does not pass the checks of a Pack saves nothing. Every function takes the Actor first. A draft is read
// and changed by its creator alone (pack-drafts.ts); nothing of the Workspace is read or changed here.
import { totalParts, type PackTotal } from "@ziffr/pack";
import { createHash } from "node:crypto";
import { dashboardTemplateReferences, type DashboardTemplateFile } from "@ziffr/pack/dashboard-template-file";
import { deckTemplateReferences, type DeckTemplateFile } from "@ziffr/pack/deck-template-file";
import { formulaKeys } from "@ziffr/pack/formula-check";
import { widgetTemplateReferences, type WidgetTemplateFile } from "@ziffr/pack/widget-template-file";
import { Refused, type Actor } from "./actor";
import { checkPack } from "./pack";
import { parsed, written, type Doc } from "./pack-draft-items";
import { offeredKept, readPackDraft, replacePackDraft } from "./pack-drafts";

/** What removing one item takes out: its name and the names of what goes with it. `stamp` goes back with the save, so
 * only what was shown is saved. */
export type PackDraftRemoval = { name: string; alsoGoes: string[]; stamp: string };

type Entry = NonNullable<Doc["contents"][string]>[number];
type Listed = { list: string; entry: Entry };

const nameOf = (e: Entry) => String(((e.metric ?? e.template ?? e.theme ?? e.design ?? e.recipe) as { name?: unknown } | undefined)?.name ?? e.key);

/** An item as a refusal names it: a widget is often called like its Metric, so it is said to be one. */
const called = ({ list, entry }: Listed) => `${list === "widgets" ? "the widget " : ""}“${nameOf(entry)}”`;

/** What one entry names of the same Pack, each as “list/key”. */
function needs({ list, entry }: Listed): string[] {
  if (list === "metrics") {
    const { metric, total } = entry as unknown as { metric: { formula?: string }; total?: PackTotal };
    return [...(metric.formula ? formulaKeys(metric.formula) : []), ...(total ? totalParts(total) : [])].map((k) => `metrics/${k}`);
  }
  const refs = list === "dashboards" ? dashboardTemplateReferences(entry.template as DashboardTemplateFile)
    : list === "decks" ? deckTemplateReferences(entry.template as DeckTemplateFile)
    : list === "widgets" ? widgetTemplateReferences(entry.template as WidgetTemplateFile)
    : {};
  return Object.entries(refs).flatMap(([to, named]) => (named as { key: string }[]).map((r) => `${to}/${r.key}`));
}

/** The given items and everything they need, directly or through another. */
function reached(from: string[], all: Map<string, Listed>): Set<string> {
  const found = new Set<string>();
  const queue = [...from];
  // A list is walked over what is added to it on the way.
  for (const id of queue) {
    const item = all.get(id);
    if (!item || found.has(id)) continue;
    found.add(id);
    queue.push(...needs(item));
  }
  return found;
}

/** The draft without one item and what only it needed, held to every check of a Pack; nothing is stored. */
async function removed(actor: Actor, draftId: string, key: string) {
  const draft = await readPackDraft(actor, draftId);
  const doc = parsed(draft, "nothing can be removed from it");
  const all = new Map<string, Listed>(Object.entries(doc.contents).flatMap(([list, entries]) => (entries ?? []).map((entry) => [`${list}/${entry.key}`, { list, entry }] as const)));
  const target = [...all].find(([, x]) => x.entry.key === key);
  // A Hierarchy needs nothing else and nothing needs it.
  const tree = !target && doc.hierarchies?.find((h) => h.key === key);
  if (tree) {
    doc.hierarchies = doc.hierarchies!.filter((h) => h !== tree);
    if (!doc.hierarchies.length) delete doc.hierarchies;
    if (!all.size && !doc.hierarchies) throw new Refused(`“${tree.name}” is all the Starter Kit holds, and a Starter Kit holds at least one thing, so nothing was changed. Add another thing first, or delete the draft under My Starter Kits.`);
    const text = written(doc);
    const checked = checkPack(text);
    if (!checked.ok) throw new Refused(`“${tree.name}” cannot be removed, so nothing was changed. ${checked.problems[0].message}`);
    const result: PackDraftRemoval = { name: tree.name, alsoGoes: [], stamp: createHash("sha256").update(draft.document).update("\0").update(text).digest("hex") };
    return { draft, text, takenFrom: draft.takenFrom, offered: draft.offered, result };
  }
  if (!target) throw new Refused("It is not in the Starter Kit any more. Load the page again.");
  const [id, item] = target;
  const name = nameOf(item.entry);
  const users = [...all].filter(([other, x]) => other !== id && needs(x).includes(id)).map(([, x]) => called(x));
  if (users.length) throw new Refused(`“${name}” cannot be removed, so nothing was changed: ${users.slice(0, 5).join(", ")}${users.length > 5 ? " and more" : ""} ${users.length === 1 ? "uses" : "use"} it. Remove ${users.length === 1 ? "that" : "those"} first.`);
  // Only a Metric or a View Design comes along, so only they go along; a Theme is picked, and stays.
  const along = [...reached([id], all)].filter((x) => x !== id && (x.startsWith("metrics/") || x.startsWith("views/")));
  // What stays needed by anything else, or is filled by a Feed, stays.
  const others = [...all.keys()].filter((x) => x !== id && !along.includes(x));
  const kept = reached([...others, ...(doc.feeds ?? []).flatMap((f) => f.fills.map((k) => `metrics/${k}`))], all);
  const gone = new Set([id, ...along.filter((x) => !kept.has(x))]);
  if (gone.size === all.size && !doc.hierarchies?.length) throw new Refused(`“${name}” is all the Starter Kit holds, and a Starter Kit holds at least one thing, so nothing was changed. Add another thing first, or delete the draft under My Starter Kits.`);

  for (const [list, entries] of Object.entries(doc.contents)) {
    const rest = (entries ?? []).filter((e) => !gone.has(`${list}/${e.key}`));
    if (rest.length) doc.contents[list] = rest;
    else delete doc.contents[list];
  }
  // A template no longer names a Metric that goes.
  const fed = (doc.feeds ?? []).map((f) => ({ ...f, fills: f.fills.filter((k) => !gone.has(`metrics/${k}`)) })).filter((f) => f.fills.length);
  if (fed.length) doc.feeds = fed;
  else delete doc.feeds;
  const text = written(doc);
  const checked = checkPack(text);
  if (!checked.ok) {
    const [p] = checked.problems;
    const [, list, at] = /^contents\.(\w+)\[(\d+)\]/.exec(p.path) ?? [];
    const where = list ? doc.contents[list]?.[Number(at)] : undefined;
    const about = where ? `“${nameOf(where)}”: ` : p.path ? `${p.path}: ` : "";
    throw new Refused(`“${name}” cannot be removed, so nothing was changed. ${about}${p.message}`);
  }
  const keys = new Set(Object.values(doc.contents).flatMap((entries) => (entries ?? []).map((e) => e.key)));
  const takenFrom = Object.fromEntries(Object.entries(draft.takenFrom).filter(([k]) => keys.has(k)));
  const offered = offeredKept(draft.offered, keys);
  const result: PackDraftRemoval = {
    name,
    alsoGoes: [...gone].filter((x) => x !== id).map((x) => nameOf(all.get(x)!.entry)),
    stamp: createHash("sha256").update(draft.document).update("\0").update(text).digest("hex"),
  };
  return { draft, text, takenFrom, offered, result };
}

/** What removing one item of the actor's draft would take out. Refused, with why, when it cannot go; nothing is stored
 * either way. */
export async function previewPackDraftRemoval(actor: Actor, draftId: string, key: string): Promise<PackDraftRemoval> {
  return (await removed(actor, draftId, key)).result;
}

/** Removes one item from the actor's draft, with what only it needed. The `stamp` of the preview comes back: when the
 * draft changed since, nothing is saved. */
export async function removePackDraftItem(actor: Actor, draftId: string, key: string, stamp: string): Promise<PackDraftRemoval> {
  const { draft, text, takenFrom, offered, result } = await removed(actor, draftId, key);
  if (stamp !== result.stamp) throw new Refused("The draft changed since you looked. Nothing was removed: look again.");
  await replacePackDraft(actor, draft.id, text, { takenFrom, offered, ifUpdatedAt: draft.updatedAt });
  return result;
}
