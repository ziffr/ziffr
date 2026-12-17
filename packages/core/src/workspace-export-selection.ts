// What the Owner ticked for a Workspace Export (GLOSSARY: Workspace Export): the ids of the Metrics, dashboards, decks and
// Workflows that go into the file. The shape arrives from a browser, so it is untrusted: it is checked here for shape
// and size only. Who may see what is decided by the core against the Workspace, never by this list; a selection can
// only narrow what the Owner sees, never widen it.

import { WORKSPACE_EXPORT_LIMITS } from "@ziffr/pack/workspace-export";

/** The ticked items; a kind that is absent means every one of that kind the Owner sees. */
export type ExportSelection = { metrics?: number[]; dashboards?: number[]; decks?: number[]; workflows?: number[] };

/** The most ids of one kind a selection holds: what a Workspace Export may hold of that kind (the Workspace's own limit), so a Workspace at its limit can untick one. */
export const SELECTION_MAX_IDS = { metrics: WORKSPACE_EXPORT_LIMITS.perKind.metric, dashboards: WORKSPACE_EXPORT_LIMITS.perKind.dashboard, decks: WORKSPACE_EXPORT_LIMITS.perKind.deck, workflows: WORKSPACE_EXPORT_LIMITS.perKind.workflow } as const;
/** The most characters of the selection as text that a request may carry. */
export const SELECTION_MAX_TEXT = 400_000;

const KINDS = ["metrics", "dashboards", "decks", "workflows"] as const;

/** A selection that is not the shape described above. */
export class SelectionProblem extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SelectionProblem";
  }
}

/** Checks the shape of a selection and returns it clean (each list without repeats); undefined stays undefined, which
 * means everything. Throws SelectionProblem for anything else: a wrong type, an unknown key, an id that is not a
 * positive whole number, or a list longer than the cap. */
export function cleanExportSelection(input: unknown): ExportSelection | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== "object" || Array.isArray(input)) throw new SelectionProblem("The selection must be an object.");
  const out: ExportSelection = {};
  for (const key of Object.keys(input)) if (!(KINDS as readonly string[]).includes(key)) throw new SelectionProblem(`The selection has no "${key.slice(0, 40)}".`);
  for (const kind of KINDS) {
    const list = (input as Record<string, unknown>)[kind];
    if (list === undefined) continue;
    if (!Array.isArray(list)) throw new SelectionProblem(`The selection's ${kind} must be a list.`);
    if (list.length > SELECTION_MAX_IDS[kind]) throw new SelectionProblem(`The selection's ${kind} has more than ${SELECTION_MAX_IDS[kind]} entries.`);
    const ids = new Set<number>();
    for (const id of list) {
      if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) throw new SelectionProblem(`The selection's ${kind} may hold only positive whole numbers.`);
      ids.add(id);
    }
    out[kind] = [...ids];
  }
  return out;
}

/** Reads the selection from the text a browser sent (JSON); empty or missing text means everything. */
export function parseExportSelection(text: unknown): ExportSelection | undefined {
  if (text === undefined || text === null || text === "") return undefined;
  if (typeof text !== "string" || text.length > SELECTION_MAX_TEXT) throw new SelectionProblem("The selection is too long.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new SelectionProblem("The selection is not readable.");
  }
  return cleanExportSelection(parsed);
}
