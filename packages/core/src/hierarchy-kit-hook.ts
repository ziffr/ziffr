// Hierarchies in a Starter Kit (spec 0131, GLOSSARY: Hierarchy, Pack): the hook by which the Business code in ee/ reads
// a Workspace's Hierarchies for a kit and makes a kit's Hierarchies, without the free core depending on it. Nothing
// registered means this Ziffr has no Hierarchies: they are left out of a Starter Kit, and said so.
// Security: the registered functions check the acting person themselves (Owner or Admin, and the feature). What is read
// holds names and settings only, never a person, a value or Item Access.
import type { PackHierarchy, PackHierarchyNumber } from "@ziffr/pack/pack-hierarchies";
import type { Actor } from "./actor";

export type { PackHierarchy, PackHierarchyNumber };

/** What the hook does with Hierarchies, each for the acting person. */
export type HierarchyKit = {
  /** The Hierarchies this person may put into a Starter Kit; none when they may not use Hierarchies. */
  list(actor: Actor): Promise<{ id: string; name: string; items: number }[]>;
  /** The picked Hierarchies as a Starter Kit writes them, and what was left out and why, in plain words. */
  read(actor: Actor, ids: string[]): Promise<{ hierarchies: PackHierarchy[]; leftOut: { name: string; why: string }[] }>;
  /** Why this person cannot set Hierarchies up, or null when they can. */
  refusal(actor: Actor): Promise<string | null>;
  /** Makes one Hierarchy with its numbers, the acting person owning every Item. A Hierarchy of the same name stays as it is.
   * `from` is the month the structure holds from; `leftOut` names the numbers that could not be added (a Rating without
   * the feature for Ratings). */
  create(actor: Actor, hierarchy: PackHierarchy, from: string): Promise<{ made: boolean; leftOut: string[] }>;
};

const slot = (): { kit?: HierarchyKit } => {
  const key = Symbol.for("ziffr.hierarchy-kit");
  const g = globalThis as unknown as Record<symbol, { kit?: HierarchyKit }>;
  return (g[key] ??= {});
};

/** Registers the Hierarchy code, at server start. */
export function registerHierarchyKit(kit: HierarchyKit): void {
  slot().kit = kit;
}

/** Forgets the registration (tests). */
export function unregisterHierarchyKit(): void {
  delete slot().kit;
}

/** The registered Hierarchy code, or null where this Ziffr has none. */
export const hierarchyKit = (): HierarchyKit | null => slot().kit ?? null;

/** The words for a Hierarchy left out where this Ziffr has none. */
export const NO_HIERARCHIES = "Hierarchies are a Business feature, which this Workspace does not have.";
