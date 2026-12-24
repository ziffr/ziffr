// Promotions (spec 0136): the plain words the screen says about parts, statuses and fields.
import type { PromotionKind, PromotionStatus } from "@ziffr/ee-promotion";

/** Each kind's heading. */
export const KIND_HEADINGS: Record<PromotionKind, string> = {
  metric: "Metrics", tag: "Tags", hierarchy: "Hierarchies", workflow: "Workflows", dashboard: "Dashboards",
  deck: "Decks", template: "Templates", theme: "Themes", view_design: "View Designs", analysis: "Analyses",
};

/** One part's kind, beside its name. */
export const KIND_WORDS: Record<PromotionKind, string> = {
  metric: "Metric", tag: "Tag", hierarchy: "Hierarchy", workflow: "Workflow", dashboard: "Dashboard",
  deck: "Deck", template: "Template", theme: "Theme", view_design: "View Design", analysis: "Analysis",
};

/** What a status says. */
export const STATUS_WORDS: Record<PromotionStatus, string> = {
  new: "New", changed: "Changed", same: "Same", changed_in_both: "Changed in both", refused: "Cannot be promoted",
};

const FIELDS: Record<string, string> = {
  allowed_min: "Allowed range from", allowed_max: "Allowed range to", formula: "Calculation", scale: "Scale",
};

/** A field's name in words. */
export function fieldWords(field: string): string {
  return FIELDS[field] ?? field.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** A field's value in words, cut where it is long. */
export function valueWords(v: unknown): string {
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "nothing";
  if (typeof v === "boolean") return v ? "yes" : "no";
  const text = Array.isArray(v) && v.every((x) => typeof x !== "object") ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v);
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
}
