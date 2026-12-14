// The words of the Funnel (GLOSSARY: Funnel; spec 0117, chart 5): the text alternative, the line of each step, the drop written beside it
// and the lines under the picture, written once from `funnelFigures` so a widget, a Snapshot and a View Link say the same. Pure. It adds
// no figure. A step the viewer may not see is only ever "not available to you": no name, no value, no id.
import { FUNNEL_RESTRICTIONS, type FunnelFigures, type FunnelRow } from "./funnel-figures";

/** What one step says: its name and value, its share of the first step and its drop, each as words. */
export type FunnelRowWords = { index: number; name: string; value: string; share: string | null; drop: string | null; note: string | null; line: string };

/** What the chart writes besides the picture, or why there is no picture. */
export type FunnelWords =
  | { ok: true; alt: string; rows: FunnelRowWords[]; period: string; hidden: string | null; needs: string }
  | { ok: false; lines: string[]; needs: string };

/** "Needs: …" from the list the core keeps, the same text the widget's setup shows. */
export const funnelNeeds = (): string => `Needs: ${FUNNEL_RESTRICTIONS.map((r) => r.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())).join("; ")}.`;

const percent = (x: number): string => `${Math.round(Math.abs(x) * 100)} %`;

/** "-35 %, 120 lost" for a drop; "no drop" for a step that lost nothing; the part is left out where the step before was 0. */
export function dropWords(drop: NonNullable<FunnelRow["drop"]>, write: (x: number) => string): string {
  if (drop.lost === 0) return "no drop";
  return drop.pct === null ? `${write(drop.lost)} lost` : `-${percent(drop.pct)}, ${write(drop.lost)} lost`;
}

/** The words of a funnel; `write` writes a value, `period` is the common period as a viewer reads it. */
export function funnelWords(f: FunnelFigures, write: (x: number) => string, period: string): FunnelWords {
  const needs = funnelNeeds();
  if (!f.ok) return { ok: false, lines: f.why, needs };
  const rows = f.rows.map((r): FunnelRowWords => {
    if (r.state === "hidden") return { index: r.index, name: "A step", value: "not available to you", share: null, drop: null, note: "Left out; no drop is worked out to or from it.", line: `Step ${r.index + 1}: not available to you, left out` };
    if (r.state === "none") return { index: r.index, name: r.name ?? "", value: "no value yet", share: null, drop: null, note: `No value for ${period}; no drop is worked out to or from it.`, line: `${r.name}: no value for ${period}` };
    const value = write(r.value ?? 0);
    const share = r.share === null ? null : `${percent(r.share)} of ${f.rows[0].name ?? "the first step"}`;
    const drop = r.drop ? dropWords(r.drop, write) : null;
    const note = r.largerThan ? `${r.name} is larger than ${r.largerThan}: not a funnel here, so no drop is drawn.` : null;
    return { index: r.index, name: r.name ?? "", value, share, drop, note, line: [`${r.name}: ${value}`, share, drop, r.largerThan ? `larger than ${r.largerThan}, no drop` : null].filter(Boolean).join(", ") };
  });
  const hidden = f.hidden > 0 ? `${f.hidden === 1 ? "One step is" : `${f.hidden} steps are`} not available to you and ${f.hidden === 1 ? "is" : "are"} left out.` : null;
  const alt = [`Funnel of ${f.rows.length} steps for ${period}.`, ...rows.map((r) => `${r.line}.`), hidden].filter(Boolean).join(" ");
  return { ok: true, alt, rows, period, hidden, needs };
}
