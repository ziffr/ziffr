// The seam between the open core and the paid Hierarchies for the question to an upper item's lead (GLOSSARY: Hierarchy,
// Hierarchy cell, Prompt; spec 0131): `ee/hierarchies` registers, when the server starts, what says what is below a cell
// and whether it is all in. The core only knows this table, never the package: with nothing registered, every question
// goes as it always did. The words are never stored: they are put in as a message leaves, for its recipient.
import { appendedLink, unlinked } from "./mail-links";

/** The code `ee/hierarchies` registers. */
export type HierarchyLeadHook = {
  /** What is below the cell's item, in words, or null unless `personId` may see every part of the sum. */
  sentence: (i: { workspaceId: string; personId: string; metricId: number; period: string }) => Promise<string | null>;
  /** Whether everything below is in; null when the Metric is no added-up cell with items below in that period. */
  below: (i: { workspaceId: string; metricId: number; period: string }) => Promise<{ complete: boolean } | null>;
};

// Kept on globalThis, like the other hooks: the start hook and the route handlers can be separate bundles.
const KEY = Symbol.for("ziffr.hierarchy-lead-hook");
const slot = (): { hook?: HierarchyLeadHook } => {
  const g = globalThis as Record<symbol, unknown>;
  return (g[KEY] ??= {}) as { hook?: HierarchyLeadHook };
};

/** Registers the code; called once at start by `ee/hierarchies`. A later call replaces the earlier. */
export function registerHierarchyLead(hook: HierarchyLeadHook): void {
  slot().hook = hook;
}

/** Takes the code out again, as an Installation without `ee/hierarchies` is; for tests. */
export function unregisterHierarchyLead(): void {
  delete slot().hook;
}

/** Whether everything below a cell is in, or null when the question is an ordinary one. Never throws: a failure asks as usual. */
export async function belowOfCell(i: { workspaceId: string; metricId: number; period: string }): Promise<{ complete: boolean } | null> {
  try {
    return (await slot().hook?.below(i)) ?? null;
  } catch (e) {
    console.error("What is below a Hierarchy cell could not be read:", e instanceof Error ? e.message : "unknown");
    return null;
  }
}

/** A Prompt's words as they leave for `personId`, with what is below in a line before the last one (how to answer).
 * Unchanged when there is nothing to say or they may not see it. Never throws: a failure sends the question without it. */
export async function withBelow(body: string, i: { workspaceId: string; personId: string; metricId: number; period: string; escape?: (s: string) => string }): Promise<string> {
  try {
    const said = await slot().hook?.sentence(i);
    if (!said) return body;
    // A name must not pass for the link an email's button is read from (mail-links.ts).
    const safe = appendedLink(said, [(process.env.ZIFFR_SITE_URL ?? "").replace(/\/+$/, "")]) ? unlinked(said) : said;
    const lines = body.split("\n");
    const last = lines.pop() as string;
    return [...lines, i.escape ? i.escape(safe) : safe, last].join("\n");
  } catch (e) {
    console.error("What is below a Hierarchy cell could not be said:", e instanceof Error ? e.message : "unknown");
    return body;
  }
}
