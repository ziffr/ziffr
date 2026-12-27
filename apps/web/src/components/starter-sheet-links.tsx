"use client";
// The starter sheet of a row template (spec 0043; GLOSSARY: Automation Template, Metric): the Metrics' slugs as a CSV for
// Google Sheets or a workbook for Excel, made in the browser from the download's own answer and kept nowhere. No key in it.
import { csvFile } from "@/lib/csv-file";
import { starterWorkbook, STARTER_SHEET_NAME, STARTER_TABLE_NAME } from "@/lib/starter-workbook";
import { save } from "@/lib/save-file";
import { Button } from "@/components/ui/button";

const LINK = "h-auto p-0 align-baseline text-xs font-normal text-foreground underline max-md:min-h-11 pointer-coarse:min-h-11";

/** The sentence with the two starter files of a row template's download. */
export function StarterSheetLinks({ startSheet, slugs }: { startSheet: string; slugs: string[] }) {
  return (
    <p className="text-xs">Put the Metrics in your sheet. For Google Sheets: <Button type="button" variant="link" className={LINK} onClick={() => save("ziffr-metrics.csv", csvFile(startSheet), "text/csv;charset=utf-8")}>download the starter sheet</Button>, then in a new Google Sheet choose File, Import, Upload. For Excel: <Button type="button" variant="link" className={LINK} onClick={() => save("ziffr-metrics.xlsx", starterWorkbook(slugs) as Uint8Array<ArrayBuffer>, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}>download the starter workbook</Button> (sheet <code>{STARTER_SHEET_NAME}</code>, table <code>{STARTER_TABLE_NAME}</code>). Both have a column <code>metric</code> with these slugs, <code>value</code>, and an optional <code>period</code>. They are made here for you and kept nowhere.</p>
  );
}
