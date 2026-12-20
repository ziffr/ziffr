// Which widget kinds may hold a Rating (GLOSSARY: Rating, Widget, Goal tile, Goals overview; spec 0122, spec 0124). Pure, so templates, Packs, the
// guard and a browser read the same list. A Rating is a Step on a Scale, so only a widget that draws Steps may hold one; every other View would
// draw it as a number on an axis. A kind says in addition whether it holds ONE Rating (the Goal tile) or MANY (the widgets of spec 0124).

/** The Goal tile: one Rating. */
export const GOAL_KIND = "goal";
/** The Goals overview: many Ratings, chosen or "all I may see". */
export const GOALS_OVERVIEW_KIND = "goals-overview";
/** Below target: the Goals with a Target that the latest Step does not meet, many Ratings. */
export const GOALS_BELOW_TARGET_KIND = "goals-below-target";

/** What changed: many Ratings, the ones whose latest Step moved since the previous check-in. */
export const GOALS_CHANGES_KIND = "goals-changes";
/** The Check-in status: many Ratings, who is expected to check in and who has (spec 0124 section 6). It names people. */
export const CHECK_INS_KIND = "goals-check-ins";
/** Then and now: many Ratings that share one Scale, chosen or "all with this Scale". */
export const GOALS_THEN_NOW_KIND = "goals-then-now";

/** The Goals heatmap: many Ratings of one cadence, a grid of Goals by period. */
export const GOALS_HEATMAP_KIND = "goals-heatmap";

/** The kinds that hold exactly one Rating. */
export const ONE_RATING_KINDS: readonly string[] = [GOAL_KIND];
/** The kinds that declare they may hold several Ratings. The next widgets of spec 0124 (heatmap, What changed ...) are added here, and only here. */
export const MANY_RATINGS_KINDS: readonly string[] = [GOALS_OVERVIEW_KIND, GOALS_BELOW_TARGET_KIND, GOALS_CHANGES_KIND, CHECK_INS_KIND, GOALS_THEN_NOW_KIND, GOALS_HEATMAP_KIND];
/** Every kind that may hold a Rating: the only place that says so. */
export const RATING_WIDGET_KINDS: readonly string[] = [...ONE_RATING_KINDS, ...MANY_RATINGS_KINDS];

/** Whether a widget of this kind holds a Rating (one or several). */
export const holdsRating = (template: string | null | undefined): boolean => typeof template === "string" && RATING_WIDGET_KINDS.includes(template);
/** Whether a widget of this kind may hold several Ratings. */
export const holdsManyRatings = (template: string | null | undefined): boolean => typeof template === "string" && MANY_RATINGS_KINDS.includes(template);

/** Whether a widget of this kind names people, so it never goes into a View Link, and shows only counts in a Snapshot. */
export const namesPeople = (template: string | null | undefined): boolean => template === CHECK_INS_KIND || template === "overdue-board"; // the Overdue board names owners and submitters (spec 0126, owner decision 2)

/** Most Ratings one widget of many draws (spec 0124 "Questions left": between 12 and 30). */
export const MANY_RATINGS_MAX = 24;

/** The widget titles told when one of these is left out of a Dashboard template or a Pack, by kind. */
export const RATING_WIDGET_TITLES: Record<string, string> = { [GOAL_KIND]: "A Goal tile", [GOALS_OVERVIEW_KIND]: "A Goals overview", [GOALS_BELOW_TARGET_KIND]: "A Below target widget", [GOALS_CHANGES_KIND]: "A What changed widget", [CHECK_INS_KIND]: "A Check-in status", [GOALS_THEN_NOW_KIND]: "A Then and now", [GOALS_HEATMAP_KIND]: "A Goals heatmap" };
