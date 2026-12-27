// The seam between the open core and the paid Hierarchies for Where used (GLOSSARY: Where used, Hierarchy, Hierarchy Item,
// Hierarchy Number; specs 0120 and 0131): `ee/hierarchies` registers, when the server starts, what says where a Hierarchy
// cell sits. The core only knows this table, never the package: with nothing registered, Where used is as it always was.
// Who may see what is decided with the sight the core hands over; the hook returns nothing the person may not see.

/** The figure a box shows, with how it is written. Never given to an Access Key. */
export type FlowFigure = { value: number; period: string; unit: string; unit_position: "before" | "after"; decimals: number; text?: string };

/** One box of the Hierarchy: the Hierarchy itself, an added-up figure above, or an item below. */
export type HierarchyBox = {
  key: string;
  kind: "hierarchy" | "added-up" | "item-below";
  column: 1 | 3 | 4;
  /** Levels above, for added-up boxes. */
  step?: number;
  name: string;
  /** The item's page: `id` is the item, `slug` the number. */
  link: { id: string; slug: string };
  note: string;
  figure?: FlowFigure;
};

/** The boxes and the lines between them; `metric:<id>` is the Metric in the middle. */
export type HierarchyFlow = { boxes: HierarchyBox[]; edges: [string, string][] };

/** What the core hands over: what this person (or key) may see, already decided. */
export type HierarchyFlowAsk = {
  workspaceId: string;
  personId: string;
  metricId: number;
  /** The Metrics they may see; an item is named only with one of its cells in here, unless `admin`. */
  seen: ReadonlySet<number>;
  /** An Owner or Admin in the app, who is given every item's name. */
  admin: boolean;
  /** Whether figures go with the boxes (the app, not an Access Key). */
  figures: boolean;
  /** The structure view (counts only): no value is read, so the count of boxes depends only on the tree. */
  structure?: boolean;
};

/** The code `ee/hierarchies` registers. */
export type HierarchyFlowHook = (ask: HierarchyFlowAsk) => Promise<HierarchyFlow | null>;

// Kept on globalThis, like the other hooks: the start hook and the route handlers can be separate bundles.
const KEY = Symbol.for("ziffr.hierarchy-flow-hook");
const slot = (): { hook?: HierarchyFlowHook } => {
  const g = globalThis as Record<symbol, unknown>;
  return (g[KEY] ??= {}) as { hook?: HierarchyFlowHook };
};

/** Registers the code; called once at start by `ee/hierarchies`. A later call replaces the earlier. */
export function registerHierarchyFlow(hook: HierarchyFlowHook): void {
  slot().hook = hook;
}

/** Takes the code out again, as an Installation without `ee/hierarchies` is; for tests. */
export function unregisterHierarchyFlow(): void {
  delete slot().hook;
}

/** Where the Metric sits in a Hierarchy, or null. Never throws: a failure shows Where used without it. */
export async function hierarchyFlow(ask: HierarchyFlowAsk): Promise<HierarchyFlow | null> {
  try {
    return (await slot().hook?.(ask)) ?? null;
  } catch (e) {
    console.error("Where a Metric sits in a Hierarchy could not be read:", e instanceof Error ? e.message : "unknown");
    return null;
  }
}
