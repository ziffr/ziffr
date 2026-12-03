/**
 * Undo (GLOSSARY: Undo): values one person sent in one upload, shown as one line with one Undo. Pure: no database.
 * Nothing in value_recordings marks an upload (each value is recorded in a transaction of its own), so values the same
 * person recorded for a Metric within a few seconds of each other count as one upload. Every period is still undone by
 * `undoValue`, whose own checks decide.
 */
import type { UndoOffer } from "./undo-offer";

/** The longest pause between two values of one upload: a bulk call records them one after the other. */
export const UPLOAD_GAP_MS = 10_000;

/** One line of the Undo list: one value, or the values of one upload. */
export type UndoItem = { kind: "one"; offer: UndoOffer } | { kind: "upload"; offers: UndoOffer[]; range: string };

const YEAR_AT_END = /^(\S.*) (\d{4})$/;

/** "20 Nov to 2 Dec 2026": the oldest and newest period, the year said once when it is the same. */
export function periodRange(offers: UndoOffer[]): string {
  const byPeriod = [...offers].sort((a, b) => a.period.localeCompare(b.period));
  const first = byPeriod[0]?.periodLabel ?? "", last = byPeriod[byPeriod.length - 1]?.periodLabel ?? "";
  const a = YEAR_AT_END.exec(first), b = YEAR_AT_END.exec(last);
  const from = a && b && a[2] === b[2] ? a[1] : first;
  return first === last ? first : `${from} to ${last}`;
}

/** Groups the offers into uploads (two or more recorded within {@link UPLOAD_GAP_MS} one after another) and single values;
 * items and the values inside an upload are ordered by period, newest first. */
export function groupUploads(offers: UndoOffer[], gapMs: number = UPLOAD_GAP_MS): UndoItem[] {
  const byTime = [...offers].sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt) || a.recording - b.recording);
  const runs: UndoOffer[][] = [];
  for (const offer of byTime) {
    const run = runs[runs.length - 1];
    const last = run?.[run.length - 1];
    if (run && last && Date.parse(offer.recordedAt) - Date.parse(last.recordedAt) <= gapMs) run.push(offer);
    else runs.push([offer]);
  }
  const newestFirst = (a: UndoOffer, b: UndoOffer) => b.period.localeCompare(a.period);
  const items = runs.map((run): UndoItem => run.length === 1 ? { kind: "one", offer: run[0]! } : { kind: "upload", offers: [...run].sort(newestFirst), range: periodRange(run) });
  const top = (i: UndoItem) => i.kind === "one" ? i.offer.period : i.offers[0]!.period;
  return items.sort((a, b) => top(b).localeCompare(top(a)));
}

/** What "Undo all" reports, in plain words: how many were undone, how many not and why (one line, the first reason). */
export function undoneWords(undone: number, failed: number, reason: string | null): string {
  const noun = (n: number) => `${n} value${n === 1 ? "" : "s"}`;
  if (!failed) return `Undone: ${noun(undone)}.`;
  return `${undone ? `Undone: ${noun(undone)}. ` : ""}${noun(failed)} could not be undone.${reason ? ` ${reason}` : ""}`;
}
