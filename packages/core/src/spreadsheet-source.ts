/**
 * The contract of the Spreadsheet Source reader: finding numbers in a person's own workbook by their Places (spec 0147).
<<<<<<< HEAD
 * Types only, built by ./spreadsheet-reading (`spreadsheetReader`) and ./spreadsheet-receiving
 * (`receiveSpreadsheetFile`); the tests are in apps/web/src/spreadsheet-source.
 * A period is its first day as yyyy-mm-dd; a week starts on its ISO Monday.
=======
 * Types only. The reader is not built yet; the tests in apps/web/src/spreadsheet-source are written against these.
 * A period is its first day as yyyy-mm-dd; a week starts on its ISO Monday.
 *
 * To be built: `spreadsheetReader` in ./spreadsheet-reading and `receiveSpreadsheetFile` in ./spreadsheet-receiving.
>>>>>>> origin/main
 */

/**
 * A file as it arrives: untrusted bytes and the name the person gave it. The name never identifies anything.
 * `modified` is when its folder says it was last changed (ISO time): of two files that agree, the newest is used.
 */
export type SpreadsheetFile = { name: string; bytes: Uint8Array; modified?: string };

/** A cell, addressed the way the person sees it: tab name and A1 address. */
export type CellAddress = { tab: string; cell: string };

/** How much of a file is read before it is refused. The reader has its own defaults; a caller may only lower them. */
<<<<<<< HEAD
export type WorkbookLimits = { fileBytes: number; unpackedBytes: number; tabs: number; rows: number; columns: number; cells: number };
=======
export type WorkbookLimits = { fileBytes: number; unpackedBytes: number; tabs: number; rows: number; columns: number };
>>>>>>> origin/main

/** Why a file is not read at all. */
export type ReadRefusal =
  | "too_large"
  | "unpacked_too_large"
  | "too_many_tabs"
  | "too_many_rows"
  | "too_many_columns"
  | "password_protected"
<<<<<<< HEAD
  | "unreadable"
  /** Reading needed more time or memory than one file may take, and was stopped. */
  | "too_involved";
=======
  | "unreadable";
>>>>>>> origin/main

/** A read workbook. Opaque: only the reader looks inside. */
export type Workbook = { readonly workbook: unique symbol };

/** The result of reading a file. */
export type ReadResult = { ok: true; workbook: Workbook } | { ok: false; refusal: ReadRefusal };

/** A Metric as the reader sees it, to suggest where it is. Only Metrics the person may submit are passed in. */
export type PlaceMetric = { id: number; name: string; otherNames: string[] };

/**
 * A name written on the `Ziffr` tab and the Metric it was matched to. Kept with the Source, so renaming the Metric never
 * breaks the file.
 */
export type NamePairing = { name: string; metricId: number };

/** What a name on the `Ziffr` tab stands for. `ambiguous` sends nothing until the person has said which one. */
export type NameMatch =
  | { kind: "metric"; metricId: number }
  | { kind: "ambiguous"; metricIds: number[] }
  | { kind: "unknown" };

/** Where the period of a single cell comes from: a cell that holds its date, or a rule the person chose. */
export type DateRule = { kind: "cell"; cell: CellAddress } | { kind: "last_completed" } | { kind: "current" };

/** Which figures of a line are actual figures rather than plan or forecast. */
export type ActualsRule =
  | { kind: "up_to_last_completed" }
  | { kind: "flag_line"; cell: CellAddress; words: string[] }
  | { kind: "header_words"; words: string[] };

/** What the person confirms about a Place, and what it keeps. */
export type PlaceSettings = {
  scale: 1 | 1000 | 1000000;
  sign: 1 | -1;
  /** A fraction in the file (0.12) is a percentage (12). */
  percent: boolean;
  periodLength: "day" | "week" | "month" | "quarter" | "year";
  actuals: ActualsRule;
  /** How numbers stored as text are written. Missing: the file holds them as numbers. */
  numberStyle?: "de" | "en" | "fr" | "ch";
  /** The cell that names the year when the headers do not ("KW 46", "M1"). */
  yearCell?: CellAddress;
  /** The year of headers such as "KW 46" or "M1" where the file does not say it: asked once, at mapping. */
  year?: number;
  /** What a fiscal year's label means, for headers like "FY27 P03". */
  fiscalYear?: { label: string; starts: string };
  /** Only for a single cell. */
  dateRule?: DateRule;
};

/** How one Metric is found in one kind of file. Stored as data; labels in it are text and never keys or queries. */
export type Place = { metricId: number; shape: "across" | "down" | "single"; settings: PlaceSettings; anchors: string[] };

/** One figure for one period. */
export type SpreadsheetValue = { metricId: number; period: string; value: number };

/**
 * Why a figure is not sent. Each has a message for people.
 * `no_value` (empty, "-", "n/a") is listed in the check and is not a problem to fix. `struck_through`, `formula_zero`
 * (a 0 from a formula whose every referenced cell is empty), `single_period_unconfirmed` and
 * `single_unchanged_without_date` are sent once the person confirms them. `period_ambiguous` also covers a year that
 * rolled over without the file saying so, and `files_disagree` holds everything of both files.
 */
export type HeldReason =
  | "not_found"
  | "found_twice"
  | "period_missing"
  | "period_ambiguous"
  | "broken"
  | "not_a_number"
  | "no_value"
  | "struck_through"
  | "formula_without_result"
  | "formula_zero"
  | "single_period_unconfirmed"
  | "single_unchanged_without_date"
<<<<<<< HEAD
  | "too_complex"
=======
>>>>>>> origin/main
  | "files_disagree";

/** A figure that is not sent. `period` is null when the whole Place is held. */
export type HeldFigure = { metricId: number; period: string | null; reason: HeldReason; message: string };

/** A figure Ziffr is sure of, against what it already has. */
export type FoundValue = SpreadsheetValue & { change: "new" | "same" | "correction" };

/** A Spreadsheet Source: the Places of one kind of file. */
export type SpreadsheetSource = { id: number; places: Place[]; names?: NamePairing[] };

/** What the reading needs besides the files. `today` is always passed in: nothing depends on the clock. */
export type ReadingContext = {
  today: string;
  previous: SpreadsheetValue[];
  /** Held figures the person has confirmed (see `HeldReason` for which can be). */
  confirmed: { metricId: number; period: string }[];
};

/** The outcome of looking for a Source's Places. A file that is not this kind of file has `recognised: false`. */
export type Reading = { recognised: boolean; values: FoundValue[]; held: HeldFigure[] };

/** What leaves the browser for a dropped file: confirmed values and the anchor labels of confirmed Places, nothing else. */
export type OutgoingValues = { values: SpreadsheetValue[]; anchors: { metricId: number; labels: string[] }[] };

/** A new Place from the cell a person clicked, with the values it would read. */
export type PlaceResult = { ok: true; place: Place; preview: SpreadsheetValue[] } | { ok: false; reason: HeldReason };

/** The reader: pure functions, used in the browser for a dropped file and on the server for a fetched one. */
export type SpreadsheetReader = {
  read(file: SpreadsheetFile, limits?: Partial<WorkbookLimits>): ReadResult | Promise<ReadResult>;
  /**
   * Matches a name by displayed name or Other Name, ignoring case and extra spaces; never by id or slug. A pairing comes
   * first and counts only if its Metric is among `metrics` (those the person may submit).
   */
  matchName(name: string, metrics: PlaceMetric[], pairings: NamePairing[]): NameMatch;
  suggestPlaces(workbook: Workbook, metrics: PlaceMetric[]): { metricId: number; at: CellAddress }[];
  placeAt(workbook: Workbook, metric: PlaceMetric, pick: CellAddress, settings: PlaceSettings, today: string): PlaceResult;
  find(files: Workbook[], source: SpreadsheetSource, context: ReadingContext): Reading;
  outgoing(reading: Reading, source: SpreadsheetSource): OutgoingValues;
};

/**
 * What receiving a fetched file may touch. There is deliberately no way to keep the file: these are all the effects.
 * A Source and its context are given only for a key of that Source.
 */
export type FetchedFilePorts = {
<<<<<<< HEAD
  sourceForKey(key: string): Promise<{ source: SpreadsheetSource; context: ReadingContext; owner: { personId: string; workspaceId: string } } | null>;
=======
  sourceForKey(key: string): Promise<{ source: SpreadsheetSource; context: ReadingContext } | null>;
>>>>>>> origin/main
  record(sourceId: number, values: SpreadsheetValue[]): Promise<void>;
  /** Tells whoever looks after the Source what was held. */
  report(sourceId: number, held: HeldFigure[]): Promise<void>;
  log(line: string): void;
};

/** The answer to the workflow: counts and codes, never content of the file. */
export type ReceiveResult =
  | { ok: true; recorded: number; held: number; recognised: boolean }
<<<<<<< HEAD
  | { ok: false; refusal: ReadRefusal | "wrong_key" | "busy" };
=======
  | { ok: false; refusal: ReadRefusal | "wrong_key" };
>>>>>>> origin/main

/** The automatic way: files handed over by a workflow that only transports, read in memory and not kept. */
export type ReceiveSpreadsheetFile = (
  ports: FetchedFilePorts,
  input: { key: string; files: SpreadsheetFile[] },
  limits?: Partial<WorkbookLimits>,
) => Promise<ReceiveResult>;
