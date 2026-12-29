// Hierarchy definitions for programs and assistants (GLOSSARY: Hierarchy, Hierarchy Number; spec 0142): reading the whole
// definition, making a Hierarchy from a tree file after its preview, and changing its items and numbers, through the same
// functions the screens use, for an Owner's or Admin's key. Item Access is who sees what and is not given or removed
// here. Moving or ending an item does change who sees it (Item Access on the items above flows down), so it needs shares:write and is
// never an assistant's (the key's kind decides, as well as how the call came in). Nor is removing a number (it archives the cells of every item) or turning on the message to leads.
// Ziffr Business License, see ../../LICENSE.
import { Refused, assertScope, hierarchyDefinerOf, type Actor, type KeyActor } from "@ziffr/core/actor";
import { isAssistants } from "@ziffr/core/api-appearance";
import { auditedAsActor } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { withVersionNote } from "@ziffr/core/versions";
import { addItem, createHierarchy, endItem, getHierarchy, hierarchyPeople, moveItem, previewHierarchy, type TreeInput, type TreePreview } from "./hierarchies";
import { attachNumber, editNumber, listNumbers, listRemovedNumbers, removeNumber, restoreNumber, setTellLeads } from "./numbers";
import { listRollUps, setRollUp } from "./rollup";

/** How many Hierarchy writes one key may make in 24 hours: one write can make thousands of cells. */
export const HIERARCHY_WRITES_PER_DAY = 300;

/** A Hierarchy as a definition: what another Workspace would need to have the same one, and the ids and version a change needs. */
export type HierarchyDefinition = {
  id: string;
  name: string;
  /** To be sent back with a change to items, which is refused if the Hierarchy changed meanwhile. */
  version: number;
  items: { id: string; name: string; ownerName: string | null; places: { parentId: string | null; from: string; last: string | null }[] }[];
  numbers: { id: string; name: string; rule: string; kind: string; period: string; aggregation: string; format: string; unit: string; unitPosition: string; polarity: string; decimals: number; scale: unknown; tellLeads: boolean; rollUps: { fromPeriod: string; ownCounts: boolean }[] }[];
  removedNumbers: { id: string; name: string }[];
};

/** One change to a Hierarchy. A month is "2026-04"; ids are those of the definition. */
export type HierarchyChange =
  | { change: "add_item"; version: number; from: string; name: string; parentId: string | null; ownerEmail?: string }
  | { change: "move_item"; version: number; from: string; itemId: string; parentId: string | null }
  | { change: "end_item"; version: number; from: string; itemId: string }
  | { change: "add_number"; name: string; rule: "added_up" | "own"; kind?: "number" | "rating"; period?: string; aggregation?: string; format?: string; unit?: string; unitPosition?: string; polarity?: string; decimals?: number; scale?: unknown }
  | { change: "edit_number"; numberId: string; name?: string; rule?: "added_up" | "own"; unit?: string; period?: string }
  | { change: "remove_number"; numberId: string }
  | { change: "restore_number"; numberId: string }
  | { change: "set_roll_up"; numberId: string; ownCounts: boolean; from: string }
  | { change: "set_tell_leads"; numberId: string; on: boolean };

function writer(actor: KeyActor): Actor {
  assertScope(actor, "workspace:write");
  return hierarchyDefinerOf(actor);
}

/** Refuses the write after `HIERARCHY_WRITES_PER_DAY`, counted from the Access Log's successful calls of the last 24 hours. */
async function withinDay(actor: KeyActor): Promise<void> {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await db().from("access_log").select("at", { count: "exact", head: true }).eq("key_id", Number(actor.key.id)).gt("at", since).gte("status", 200).lt("status", 300).eq("method", "POST").like("route", "/api/v1/hierarchies%").throwOnError();
  if ((count ?? 0) >= HIERARCHY_WRITES_PER_DAY) throw new Refused(`This key made ${HIERARCHY_WRITES_PER_DAY} Hierarchy writes in the last 24 hours. Try again later, or change the Hierarchy in Ziffr.`);
}

const written = <T>(actor: KeyActor, work: () => Promise<T>): Promise<T> => auditedAsActor(actor, () => withVersionNote("Changed through the API", work));

/** One Hierarchy's definition (scope metrics:read; Owners and Admins only). Names of owners, never their addresses; no Item Access. */
export async function readHierarchyDefinitionWithKey(actor: KeyActor, id: string): Promise<HierarchyDefinition> {
  assertScope(actor, "metrics:read");
  const person = hierarchyDefinerOf(actor);
  const h = await getHierarchy(person, id);
  const numbers = await listNumbers(person, h.id);
  const [rollUps, removedNumbers, { data: more }] = await Promise.all([
    listRollUps(person, h.id, numbers.map((n) => n.id)),
    listRemovedNumbers(person, h.id),
    db().from("hierarchy_numbers").select("id, format, unit_position, polarity, decimals, scale").eq("workspace_id", person.workspaceId).eq("hierarchy_id", h.id).is("removed_at", null).throwOnError(),
  ]);
  const settings = new Map((more ?? []).map((m) => [m.id as string, m]));
  return {
    id: h.id,
    name: h.name,
    version: h.version,
    items: h.items.map((i) => ({ id: i.id, name: i.name, ownerName: i.ownerName, places: h.places.filter((p) => p.itemId === i.id).map((p) => ({ parentId: p.parentId, from: p.from, last: p.last })) })),
    numbers: numbers.map((n) => {
      const s = settings.get(n.id)!;
      return { ...n, format: s.format as string, unitPosition: s.unit_position as string, polarity: s.polarity as string, decimals: s.decimals as number, scale: s.scale as unknown, rollUps: rollUps[n.id] ?? [] };
    }),
    removedNumbers,
  };
}

/** Without `previewKey`, what the tree file would make; nothing is written. With it, makes exactly that. */
export async function createHierarchyWithKey(actor: KeyActor, input: TreeInput & { previewKey?: unknown }): Promise<{ id: string | null; preview: TreePreview | null }> {
  const person = writer(actor);
  if (!input.previewKey) return { id: null, preview: await previewHierarchy(person, input) };
  await withinDay(actor);
  const { id } = await written(actor, () => createHierarchy(person, { ...input, previewKey: input.previewKey }));
  return { id, preview: null };
}

/**
 * One change to a Hierarchy's items or numbers. An assistant (a call through MCP, or a key that is not a program's, as
 * `isAssistants` decides) may not move or end an item (that changes
 * who sees its numbers and those of everything below it), remove a number (every item's cell of it is archived) nor turn on the message to leads (it makes Ziffr write to people):
 * text an assistant read could talk it into any of them. A program's key moves or ends an item only with shares:write as well.
 * Answers with a new id, if one was made.
 */
export async function changeHierarchyWithKey(actor: KeyActor, hierarchyId: string, c: HierarchyChange, call: { assistant?: boolean } = {}): Promise<{ id: string | null }> {
  const person = writer(actor);
  const moves = c.change === "move_item" || c.change === "end_item";
  const needsProgram = moves || c.change === "remove_number" || (c.change === "set_tell_leads" && c.on);
  const restricted = needsProgram && (await isAssistants(actor, call));
  if (c.change === "set_tell_leads" && restricted) throw new Refused("An assistant does not turn on the message to leads: it makes Ziffr write to people. Turn it on in Ziffr.");
  if (c.change === "remove_number" && restricted) throw new Refused("An assistant does not remove a number: that takes it off every item. Remove it in Ziffr.");
  if (moves) {
    if (restricted) throw new Refused(`An assistant does not ${c.change === "move_item" ? "move" : "end"} an item: that changes who sees it. Do it in Ziffr.`);
    assertScope(actor, "shares:write");
  }
  await withinDay(actor);
  return written(actor, async () => {
    switch (c.change) {
      case "add_item": {
        const email = c.ownerEmail?.trim().toLowerCase();
        const owner = email ? (await hierarchyPeople(person)).find((p) => p.email === email) : undefined;
        if (email && !owner) throw new Refused("Choose an owner who is a Member of this Workspace.");
        return addItem(person, { ...c, hierarchyId, ownerId: owner?.id });
      }
      case "move_item":
        await moveItem(person, { ...c, hierarchyId });
        break;
      case "end_item":
        await endItem(person, { ...c, hierarchyId });
        break;
      case "add_number":
        return attachNumber(person, { ...c, hierarchyId });
      case "edit_number": {
        // What is not named stays as it is.
        const now = (await listNumbers(person, hierarchyId)).find((n) => n.id === c.numberId);
        if (!now) throw new Refused("That number was not found.");
        await editNumber(person, { hierarchyId, numberId: now.id, name: c.name ?? now.name, rule: c.rule ?? now.rule, unit: c.unit ?? now.unit, period: c.period ?? now.period });
        break;
      }
      case "remove_number":
        await removeNumber(person, { hierarchyId, numberId: c.numberId });
        break;
      case "restore_number":
        await restoreNumber(person, { hierarchyId, numberId: c.numberId });
        break;
      case "set_roll_up":
        await setRollUp(person, { hierarchyId, numberId: c.numberId, ownCounts: c.ownCounts, from: c.from.length === 7 ? `${c.from}-01` : c.from });
        break;
      case "set_tell_leads":
        await setTellLeads(person, { hierarchyId, numberId: c.numberId, on: c.on });
        break;
    }
    return { id: null };
  });
}
