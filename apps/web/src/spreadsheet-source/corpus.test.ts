/**
 * The self-check of the Spreadsheet Source corpus (spec 0147). Runs today: it shows that the truth is really in the
 * files, that every trait of the spec has a case, and that the committed truth is what the generator writes.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

<<<<<<< HEAD
import { BIG, CORPUS, file, generated, truth, type Evidence, type TruthCase, type TruthValue } from "./corpus";
=======
import { CORPUS, file, generated, truth, type Evidence, type TruthCase, type TruthValue } from "./corpus";
>>>>>>> origin/main

const words = (s: string) => s.split(" ");

/** Every item of the test tables A and B of the spec. */
const TRAITS: Record<string, string[]> = {
  A1: words("across down transposed several_tables leading_empty two_row_header merged_labels"),
  A2: words("one_row one_column one_cell thirty_metrics_12_tabs hidden_tab twenty_plus_tabs"),
  A3: words("same_label_sections near_identical spaces_breaks_footnotes"),
  A4: words("real_dates serial_numbers month_end de_short de_long fr es it week quarter fiscal_period month_numbers mixed"),
  A5: words("actual_and_plan forecast_filled ytd_total_quarter_variance prior_year_block"),
  A6: words(
    "decimal_comma thousands_dot thousands_comma thousands_space thousands_nbsp thousands_apostrophe currency percent " +
      "negatives_parentheses negatives_trailing in_thousands in_millions costs_negative dash_na_empty text_numbers",
  ),
  A7: words("ref div0 na no_saved_result external_link"),
  A8: words("colours conditional_formats hidden_and_grouped strikethrough narrow_columns"),
  A9: words("de en fr es it nl pl mixed"),
  A10: words("xlsx xlsm xls ods csv_semicolon csv_windows_1252 csv_utf8_bom google_sheets_export"),
  A11: words(
    "mixed_typed_and_formula formula_across_tabs shared_and_array formula_replaced_and_back formula_zero_empty_source " +
      "typed_zero formula_text_or_empty_string",
  ),
  B: words(
    "new_file_name new_column new_row inserted_above_left rows_reordered tab_renamed_reordered label_renamed label_twice " +
      "section_removed forecast_became_actual earlier_month_corrected single_updated single_not_updated " +
      "single_date_cell_moved single_without_date year_rolls_over similar_file_refused two_files_disagree same_file_again",
  ),
  EC: words(
    "broken_holds_the_period_only no_value_listed hidden_label_twice struck_through single_first_time year_asked_at_mapping " +
      "year_rolls_over_unsaid external_link two_files_agree two_files_disagree zero_formula",
  ),
};

const bytes = (folder: string): number =>
  readdirSync(folder, { withFileTypes: true }).reduce(
    (sum, e) => sum + (e.isDirectory() ? bytes(join(folder, e.name)) : statSync(join(folder, e.name)).size),
    0,
  );

/** The cells of a delimited file, read without the product and without the library's guessing. */
function csvCells(path: string, format: string): string[][] {
  const text = new TextDecoder(format === "csv-1252" ? "windows-1252" : "utf-8").decode(readFileSync(path));
  return text.split("\r\n").map((line) => line.split(";"));
}

/** A number written as text, by the convention the generator used. */
function parsed(text: string, style: string): number {
  const negative = /^\(.*\)$|-/.test(text);
  let digits = text.replace(/[^0-9.,]/g, "").replace(/^[.,]+|[.,]+$/g, "");
  if (style === "de" || style === "fr") digits = digits.replace(/\./g, "").replace(",", ".");
  else digits = digits.replace(/,/g, "");
  return (negative ? -1 : 1) * Number(digits);
}

type Found = { v?: unknown; t: string; f?: string } | undefined;

function opened(c: TruthCase, version: number, folder: string): (e: Evidence) => Found {
  const f = c.versions[version].files[c.versions[version].main];
  if (f.format.startsWith("csv")) {
    const rows = csvCells(join(folder, f.path), f.format);
    return (e) => {
      const at = XLSX.utils.decode_cell(e.cell);
      return { v: rows[at.r]?.[at.c], t: "s" };
    };
  }
  const book = XLSX.read(file(f.path, f.name, folder).bytes, { cellFormula: true, sheetStubs: true });
  return (e) => book.Sheets[e.tab]?.[e.cell] as Found;
}

/** Every value of the case is in its file, and is the number in the cell in Ziffr's units. */
function checkFiles(c: TruthCase, folder: string) {
  c.versions.forEach((version, i) => {
    const cell = opened(c, i, folder);
    const text = version.files[version.main].format.startsWith("csv");
    const holds = (e: Evidence, what: string) => {
      const found = cell(e);
      const where = `${c.id}: ${what} ${e.tab}!${e.cell}`;
      if (e.raw === null && !e.formula) return expect(found?.v, `${where} is not empty`).toBeUndefined();
      expect(found, `${where} is missing`).toBeDefined();
      if (!text) expect(found!.f !== undefined, `${where}: formula or typed`).toBe(e.formula);
      if (!e.saved) return;
      if (/^#(REF!|DIV\/0!|N\/A)$/.test(String(e.raw))) expect(found!.t, `${where} is not an error`).toBe("e");
      else if (e.raw === null || e.raw === "") expect(found!.v ?? "", where).toBe("");
      else if (typeof e.raw === "number") expect(Number(found!.v), where).toBeCloseTo(e.raw, 6);
      else expect(found!.v, where).toBe(e.raw);
    };
    const check = (v: TruthValue) => {
      holds(v.at, "value");
      if (v.dateAt) holds(v.dateAt, "date");
      const s = c.places.find((p) => p.metric === v.metric)!.settings;
      const number = typeof v.at.raw === "number" ? v.at.raw : parsed(v.at.raw as string, s.numberStyle!);
      expect(number * s.scale * s.sign * (s.percent ? 100 : 1), `${c.id}: ${v.metric} ${v.period}`).toBeCloseTo(v.value, 6);
    };
    [...version.expect.values, ...version.expect.may].forEach(check);
    for (const h of version.expect.held) {
      if (!h.at) continue;
      holds(h.at, "held");
      if (h.reason === "formula_without_result") expect(h.at.saved, c.id).toBe(false);
      if (h.reason === "formula_zero") expect([h.at.formula, h.at.raw], c.id).toEqual([true, 0]);
      if (h.reason === "broken") expect(String(h.at.raw), c.id).toMatch(/^#/);
    }
  });
}

describe("the Spreadsheet Source corpus", () => {
  const cases = truth();

  it("has a case for every trait of the spec's tables A and B", () => {
    const covered = new Set(cases.flatMap((c) => c.traits));
    const wanted = Object.entries(TRAITS).flatMap(([row, traits]) => traits.map((t) => `${row}.${t}`));
    expect(wanted.filter((t) => !covered.has(t))).toEqual([]);
    expect([...covered].filter((t) => t !== "C" && !wanted.includes(t))).toEqual([]);
  });

  it("covers every test row in the spec's coverage table", () => {
    const spec = readFileSync(join(__dirname, "../../../../docs/specs/0147-numbers-where-they-are.md"), "utf8");
    const table = spec.slice(spec.indexOf("### Which test covers which spec row"));
    const rows = [...Object.keys(TRAITS).filter((t) => t !== "EC"), "Edge cases", "C1", "C2", "C3", "C4", "C5", "C6", "E", "F", "G", "Names"];
    for (let i = 1; i <= 12; i++) rows.push(`D${i}`);
    for (const row of rows) expect(table, row).toContain(`| ${row} |`);
  });

  it("names, for the real applications, cases that cover every trait of A", () => {
    const readme = readFileSync(join(__dirname, "../../../../packages/core/src/test/workbooks/real/README.md"), "utf8");
    const named = new Set([...readme.matchAll(/`([a-z0-9]+-[\w-]+)`/g)].map((m) => m[1]));
    for (const id of named) expect(cases.map((c) => c.id), `the README names ${id}`).toContain(id);
    const covered = new Set(cases.filter((c) => named.has(c.id)).flatMap((c) => c.traits));
    const wanted = Object.entries(TRAITS).filter(([row]) => row.startsWith("A")).flatMap(([row, traits]) => traits.map((t) => `${row}.${t}`));
    expect(wanted.filter((t) => !covered.has(t))).toEqual([]);
  });

  it("stays small and holds every file the truth names", () => {
    expect(bytes(CORPUS)).toBeLessThan(2 * 1024 * 1024);
    for (const c of cases) {
      for (const f of c.versions.flatMap((v) => v.files)) expect(statSync(join(CORPUS, f.path)).size).toBeGreaterThan(0);
    }
  });

  it.each(cases.map((c) => [c.id, c] as const))("%s: the truth is in the file", (_, c) => checkFiles(c, CORPUS));

  it("is what the generator writes", { timeout: 60_000 }, async () => {
    await generated([], (folder) => {
      expect(readFileSync(join(folder, "truth.json"), "utf8")).toBe(readFileSync(join(CORPUS, "truth.json"), "utf8"));
    });
  });

<<<<<<< HEAD
  it("the large workbooks hold their truth, stay a few megabytes and are what the generator writes", { timeout: 120_000 }, async () => {
    expect(bytes(BIG)).toBeLessThan(8 * 1024 * 1024);
    const large = truth(BIG);
    for (const c of large) checkFiles(c, BIG);
    await generated(["--big"], (folder) => expect(truth(folder)).toEqual(large));
  });

=======
>>>>>>> origin/main
  it("the random workbooks hold their truth too", { timeout: 60_000 }, async () => {
    await generated(["--random", "50"], (folder) => {
      const random = truth(folder);
      expect(random).toHaveLength(50);
      for (const c of random) checkFiles(c, folder);
    });
  });
});
