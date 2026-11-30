// How many Packs the New dashboard window deals with (spec 0072; GLOSSARY: Pack, Dashboard). On its own so that the
// window, in the browser, and the core can both read it.

/** How many Packs the window shows at most, and of how many listed ones it asks what they hold: each of those costs one
 * of the Installation's drawing fetches, so fewer than the Packs page asks for. */
export const DASHBOARD_PACKS = { shown: 6, lookedAt: 12 } as const;

/** Whether the window offers a Pack to this person: it makes a dashboard, and where it holds Themes and the Workspace
 * has not got it, only an Owner is offered it, since only an Owner may add it. */
export const offersPack = (pack: { dashboard: boolean; needsOwner: boolean; installed: boolean }, owner: boolean): boolean =>
  pack.dashboard && (owner || pack.installed || !pack.needsOwner);

