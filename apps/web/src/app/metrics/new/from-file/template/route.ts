// The template of a Metric File (spec 0115; GLOSSARY: Metric File): the header row and one example row, written with the cell
// rule of csv-cells.ts. Only for those who may use the page; for anyone else there is nothing here. Ticket #3042 finishes it.
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { textCell } from "@ziffr/core/csv-cells";
import { METRIC_FILE_COLUMNS } from "@ziffr/core/metrics-from-file";
import { mayUseMetricFile } from "@ziffr/core/metrics-from-file-may";

/** One made-up row in the words the columns take; an empty cell takes the form's own choice. */
const EXAMPLE: Record<(typeof METRIC_FILE_COLUMNS)[number], string> = {
  "Name": "Weekly sign-ups", "Description": "New accounts opened in the week.", "Owner email": "", "How often": "Weekly",
  "Number style": "Number", "Unit": "sign-ups", "Unit position": "After", "Decimals": "0", "Which way is good": "Higher is better",
  "Target from": "", "Target to": "", "Periods add up as": "Sum", "If a period gets several values": "Last", "Who submits": "",
  "Ways to send values": "", "Ask for a note": "Always", "How progress is judged": "Workspace default", "How it is calculated": "", "Other names": "",
};

/** The template file. */
export async function GET() {
  // Not in the shared demo, as the entry points are hidden there too.
  if ((await isDemo()) || !mayUseMetricFile(await currentActor())) notFound();
  const row = (cells: readonly string[]) => cells.map(textCell).join(",");
  const body = `${row(METRIC_FILE_COLUMNS)}\r\n${row(METRIC_FILE_COLUMNS.map((c) => EXAMPLE[c]))}\r\n`;
  return new Response(`﻿${body}`, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="metric-file-template.csv"', "cache-control": "private, no-store" },
  });
}
