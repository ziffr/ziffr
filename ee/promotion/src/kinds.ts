// Promotion (spec 0136): the kinds of part a Promotion moves, the left-hand column of the spec. Pure.

/** Every movable kind, in the order parts are listed. A Rating Scale is part of its Metric, an Analysis Recipe is a
 * View Design, and Widgets are part of their Dashboard. */
export const PROMOTION_KINDS = ["metric", "tag", "hierarchy", "workflow", "dashboard", "deck", "template", "theme", "view_design", "analysis"] as const;

/** One movable kind. */
export type PromotionKind = (typeof PROMOTION_KINDS)[number];

/** The table each kind's parts live in. */
export const KIND_TABLES: Record<PromotionKind, string> = {
  metric: "metrics", tag: "tags", hierarchy: "hierarchies", workflow: "workflows", dashboard: "dashboards",
  deck: "decks", template: "team_templates", theme: "themes", view_design: "view_designs", analysis: "widgets",
};

/** A part named by a browser: its kind and its row id in its Workspace. */
export type PartRef = { kind: PromotionKind; id: string };
