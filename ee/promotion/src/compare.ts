// Promotion (spec 0136): comparing one part as it is in the two Workspaces, field by field, against what was last
// promoted between them. Pure.
import type { Part } from "./definitions";
import { named } from "./refs";

/** How a part stands against the target. */
export type PromotionStatus = "new" | "changed" | "same" | "changed_in_both" | "refused";

/** Which side changed a field since the last Promotion; null where nothing was promoted before. */
export type ChangedSide = "source" | "target" | "both" | null;

/** One field that differs: what the target has (was) and what the source has (now). */
export type FieldChange = {
  field: string;
  /** The Widget or Hierarchy entry the field belongs to. */
  item: string | null;
  was: unknown;
  now: unknown;
  changedSide: ChangedSide;
  /** Whether it is taken unless the person says otherwise: not where the target changed it. */
  defaultTake: boolean;
};

/** The fields of a part that differ, with the status they give. */
export function compare(source: Part, target: Part, base: Record<string, string> | undefined, hash: (v: unknown) => string, names: { was: ReadonlyMap<string, string>; now: ReadonlyMap<string, string> }): { status: PromotionStatus; changes: FieldChange[]; keys: string[] } {
  const changes: FieldChange[] = [];
  // The definition's own name of each change, in step with them. It holds lineages, so it stays on the server.
  const keys: string[] = [];
  for (const key of [...new Set([...Object.keys(source.fields), ...Object.keys(target.fields)])]) {
    const now = hash(source.fields[key]);
    const was = hash(target.fields[key]);
    if (now === was) continue;
    let side: ChangedSide = null;
    if (base) {
      const last = base[key] ?? hash(null);
      side = now === last ? "target" : was === last ? "source" : "both";
    }
    keys.push(key);
    const cut = key.indexOf("/");
    const lineage = cut < 0 ? "" : key.slice(0, cut);
    changes.push({
      field: cut < 0 ? key : key.slice(cut + 1),
      item: cut < 0 ? null : source.items.get(lineage) ?? target.items.get(lineage) ?? null,
      was: named(target.fields[key] ?? null, names.was),
      now: named(source.fields[key] ?? null, names.now),
      changedSide: side,
      defaultTake: side === null || side === "source",
    });
  }
  if (!changes.length) return { status: "same", changes, keys };
  const sides = new Set(changes.map((c) => c.changedSide));
  const both = sides.has("both") || (sides.has("source") && sides.has("target"));
  return { status: both ? "changed_in_both" : "changed", changes, keys };
}
