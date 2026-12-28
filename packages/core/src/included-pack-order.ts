/**
 * The order of Ziffr's own Packs (Pack). A leaf file with no imports, so analytics.ts can read it
 * without a circular import through included-packs.
 */
/** The order Ziffr ships its Packs in (and First Steps ranks ties by): the five business Packs, the function Packs, the rest. */
export const INCLUDED_PACK_ORDER = [
  "ziffr/saas-metrics", "ziffr/online-shop", "ziffr/agency", "ziffr/sports-club", "ziffr/board-meeting",
  "ziffr/sales", "ziffr/sales-forecast", "ziffr/finance", "ziffr/subscription-billing", "ziffr/people", "ziffr/customer-support", "ziffr/fulfilment",
  "ziffr/workspace-usage", "ziffr/ziffr-operations", "ziffr/github-repository",
] as const;

/** The day each of Ziffr's own kits first came with it, for “Newest” (spec 0140); a new kit is added here. */
export const INCLUDED_KIT_ADDED: Readonly<Record<string, string>> = {
  "ziffr/agency": "2026-11-20",
  "ziffr/board-meeting": "2026-11-20",
  "ziffr/customer-support": "2026-11-23",
  "ziffr/finance": "2026-11-20",
  "ziffr/fulfilment": "2026-11-20",
  "ziffr/github-repository": "2026-12-09",
  "ziffr/online-shop": "2026-11-20",
  "ziffr/people": "2026-11-20",
  "ziffr/saas-metrics": "2026-11-20",
  "ziffr/sales-forecast": "2026-11-26",
  "ziffr/sales": "2026-11-20",
  "ziffr/sports-club": "2026-11-20",
  "ziffr/subscription-billing": "2026-12-28",
  "ziffr/workspace-usage": "2026-11-21",
  "ziffr/ziffr-operations": "2026-11-20",
};
