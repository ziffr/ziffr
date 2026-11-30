// How many Packs the New dashboard window deals with (spec 0072; GLOSSARY: Pack, Dashboard). On its own so that the
// window, in the browser, and the core can both read it.

/** How many Packs the window shows at most, and of how many listed ones it asks what they hold: each of those costs one
 * of the Installation's drawing fetches, so fewer than the Packs page asks for. */
export const DASHBOARD_PACKS = { shown: 6, lookedAt: 12 } as const;
