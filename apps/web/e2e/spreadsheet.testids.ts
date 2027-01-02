/**
 * The `data-testid` contract of the Spreadsheet Source screens (spec 0147, "Built for automated testing"). The browser
 * tests find controls only through these, so the screens must carry them. Values that a test reads are attributes, not
 * words, so wording and number formats may change freely.
 */

/** Where the screens start: the list of the person's own Spreadsheet Sources and the field to drop a workbook. */
export const ROUTE = "/sources/spreadsheet";

export const ids = {
  /** The `<input type="file">` behind the drop area. */
  file: "spreadsheet-file",
  /** Why a file was not taken; `data-code` is the `ReadRefusal`. */
  refusal: "spreadsheet-refusal",
  /** A listed Source; `data-source` is its id. */
  source: "spreadsheet-source",

  /** One per Metric the person may submit; `data-metric` is the Metric's id, `data-state` is suggested, confirmed or open. */
  metric: "spreadsheet-metric",
  /** Inside `metric`: takes the suggestion. */
  confirm: "spreadsheet-confirm",
  /** Inside `metric`: lets the person click the cell in the grid. */
  pick: "spreadsheet-pick",
  /** A tab of the workbook; `data-tab` is its name. */
  tab: "spreadsheet-tab",
  /** A cell of the grid, a button reachable by keyboard; `data-cell` is its address such as `C7`. */
  cell: "spreadsheet-cell",
  /** A value as Ziffr would record it; `data-metric`, `data-period` (yyyy-mm-dd) and `data-value` (plain number). */
  preview: "spreadsheet-preview",
  /** "Something looks wrong?": opens the scale, sign and date choices. */
  wrong: "spreadsheet-wrong",
  scale: "spreadsheet-scale",
  sign: "spreadsheet-sign",
  percent: "spreadsheet-percent",
  /** A choice of how actual figures are told; `data-kind` is the `ActualsRule` kind. */
  actuals: "spreadsheet-actuals",
  /** Saves the Place shown. */
  save: "spreadsheet-save-place",

  /** A name on the `Ziffr` tab that fits two Metrics, asked about; `data-name` is the name as written. */
  nameQuestion: "spreadsheet-name-question",
  /** Inside `nameQuestion`: picks a Metric; `data-metric` is its id. */
  nameChoice: "spreadsheet-name-choice",

  /** To the check of all values. */
  check: "spreadsheet-check",
  /** A value about to be sent; the same attributes as `preview`, and `data-change` new, same or correction. */
  value: "spreadsheet-value",
  /** A held figure; `data-metric`, `data-period` (empty for the whole Place) and `data-code` (the `HeldReason`). */
  held: "spreadsheet-held",
  /** Inside `held`: map this Place again with one click in the grid. */
  fix: "spreadsheet-fix",
  /** Inside `held`: the person confirms a figure held for them to decide (see `HeldReason` for which). */
  confirmHeld: "spreadsheet-confirm-held",
  send: "spreadsheet-send",
  /** Shown once sent; `data-recorded` is the number of figures recorded. */
  sent: "spreadsheet-sent",
} as const;
