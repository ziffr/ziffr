/**
 * The order of Ziffr's own Packs (Pack). A leaf file with no imports, so analytics.ts can read it
 * without a circular import through included-packs.
 */
/** The order Ziffr ships its Packs in (and First Steps ranks ties by): the five business Packs, the function Packs, the rest. */
export const INCLUDED_PACK_ORDER = [
  "ziffr/saas-metrics", "ziffr/online-shop", "ziffr/agency", "ziffr/sports-club", "ziffr/board-meeting",
  "ziffr/sales", "ziffr/sales-forecast", "ziffr/finance", "ziffr/people", "ziffr/customer-support", "ziffr/fulfilment",
  "ziffr/workspace-usage", "ziffr/ziffr-operations", "ziffr/github-repository",
] as const;
