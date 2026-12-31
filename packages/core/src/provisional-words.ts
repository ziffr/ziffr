// How a Provisional value is marked wherever it is shown or leaves Ziffr (GLOSSARY: Provisional value; spec 0149):
// always in words, with the day it stands for. Pure, so a browser may import it. Nothing here reads anything.
import { formatValue, type ValueUnit } from "./format";
import type { NumberStyle } from "./number-style";

/** A Metric's Provisional value as a page or a program carries it: for display only, never counted. */
export type ShownProvisional = { period: string; asOf: string; value: number };

/** The as-of day in words: "14 October", short "14 Oct". */
export function asOfDay(asOf: string, short = false): string {
  return new Date(`${asOf.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: short ? "short" : "long", timeZone: "UTC" });
}

/** The mark beside a number: "Provisional, as of 14 October". */
export const provisionalMark = (asOf: string): string => `Provisional, as of ${asOfDay(asOf)}`;

/** The mark inside the value itself, for plain text and chat: "1,240 (provisional, 14 Oct)". */
export const provisionalText = (m: ValueUnit, p: ShownProvisional, style: NumberStyle): string =>
  `${formatValue(m, p.value, style)} (provisional, ${asOfDay(p.asOf, true)})`;
