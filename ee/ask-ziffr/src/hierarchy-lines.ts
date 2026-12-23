// The lines Ask Ziffr writes for a Hierarchy (GLOSSARY: Ask Ziffr, Hierarchy, Hierarchy Item, Hierarchy Number; spec 0131):
// one per item, with the added-up figure and how many parts are in, the item's own figure, Target and gap, written as the
// web table writes them (Number Style, the number's unit and Scale). The model only says which lines to show; it never types
// a figure. Pure: it is handed a row the core already cut to what the asker may see. Ziffr Business License, see ../../LICENSE.
import { gapText } from "@ziffr/core/compare";
import { formatValue, targetText } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import { periodLabel, type YearStart } from "@ziffr/core/periods";
import { scaleOf, stepLabel } from "@ziffr/core/rating-scale";
import type { ItemTable, TableRow } from "@ziffr/ee-hierarchies";
import { hasLink, plain, stripMarkup } from "./compose";

/** A name from the Workspace made safe to put in an answer: no markup, no link, at most 80 characters. */
export function safeName(name: string): string {
  const s = stripMarkup(plain(name)).replace(/\s+/g, " ").trim().slice(0, 80);
  return !s || hasLink(s) ? "(a name that cannot be shown)" : s;
}

/** One item's line in English and German. A sum that is not complete is said as such, never as the total. */
export function itemLine(row: TableRow, n: NonNullable<ItemTable["number"]>, start: string, yearStart: YearStart, style: NumberStyle): { en: string; de: string } {
  const scale = scaleOf(n.scale);
  // Step labels and units are typed by people too: cleaned like a name.
  const shown = { ...n, unit: n.unit ? safeName(n.unit) : n.unit };
  const value = (v: number) => (scale ? safeName(stepLabel(scale, v)) : formatValue(shown, v, style));
  const write = (de: boolean): string => {
    const say = (en: string, german: string) => (de ? german : en);
    const sum = row.hasBelow && n.addedUp ? row.sum : null;
    const parts: string[] = [];
    if (row.hasBelow && n.addedUp) {
      if (!sum) parts.push(say("no added-up figure you may see", "keine Summe, die du sehen darfst"));
      else if (sum.updating || sum.countIn === null) parts.push(say("the added-up figure is being worked out", "die Summe wird gerade berechnet"));
      else if (sum.value === null) parts.push(say(`nothing is in yet (0 of ${sum.countOf})`, `noch nichts da (0 von ${sum.countOf})`));
      else if (sum.countIn < sum.countOf) parts.push(say(`${value(sum.value)} so far, ${sum.countIn} of ${sum.countOf} in, not the total`, `bisher ${value(sum.value)}, ${sum.countIn} von ${sum.countOf} da, nicht die Gesamtsumme`));
      else parts.push(say(`${value(sum.value)} added up, ${sum.countIn} of ${sum.countOf} in`, `${value(sum.value)} zusammen, ${sum.countIn} von ${sum.countOf} da`));
    }
    const added = row.hasBelow && n.addedUp;
    if (row.notApplicable) parts.push(say("Not applicable", "Nicht zutreffend"));
    else if (row.own !== null) {
      const own = value(row.own);
      if (row.ownRollsUp) parts.push(say(`own figure ${own}, which counts for the level above`, `eigene Zahl ${own}, die oben zählt`));
      else parts.push(added ? say(`own figure ${own}`, `eigene Zahl ${own}`) : own);
    } else if (!added) parts.push(say("no value recorded", "kein Wert erfasst"));
    if (row.target) parts.push(`${say("Target", "Ziel")} ${targetText({ ...shown, target_min: row.target.min, target_max: row.target.max, total: undefined }, style)}`);
    if (row.gap !== null) {
      parts.push(de ? (row.gap === 0 ? "im Ziel" : `Abstand zum Ziel ${row.gap > 0 ? "+" : "-"}${formatValue(shown, Math.abs(row.gap), style)}`) : gapText(shown, row.gap, style));
    }
    return `${safeName(row.name)}, ${safeName(n.name)}, ${periodLabel(start, n.span, yearStart)}: ${parts.join("; ")}`;
  };
  return { en: write(false), de: write(true) };
}
