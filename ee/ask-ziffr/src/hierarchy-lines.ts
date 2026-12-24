// The lines Ask Ziffr writes for a Hierarchy (GLOSSARY: Ask Ziffr, Hierarchy, Hierarchy Item, Hierarchy Number; spec 0131):
// one per item, with the added-up figure and how many parts are in, the item's own figure, Target and gap, written as the
// web table writes them (Number Style, the number's unit and Scale). The model only says which lines to show; it never types
// a figure. Pure: it is handed a row the core already cut to what the asker may see. Ziffr Business License, see ../../LICENSE.
import { gapText } from "@ziffr/core/compare";
import { formatValue, targetText } from "@ziffr/core/format";
import type { Missing } from "@ziffr/ee-hierarchies";
import type { NumberStyle } from "@ziffr/core/number-style";
import { periodLabel, type YearStart } from "@ziffr/core/periods";
import { scaleOf, stepLabel } from "@ziffr/core/rating-scale";
import type { ItemTable, TableRow } from "@ziffr/ee-hierarchies";
import { germanPeriod, hasLink, plain, stripMarkup } from "./compose";

/** A name from the Workspace made safe to put in an answer: no markup, no link, at most 80 characters. */
export function safeName(name: string): string {
  const s = stripMarkup(plain(name)).replace(/\s+/g, " ").trim().slice(0, 80);
  return !s || hasLink(s) ? "(a name that cannot be shown)" : s;
}

/** A line in both languages Ziffr writes in. */
export type Both = { en: string; de: string };
type HierarchyNumberShown = NonNullable<ItemTable["number"]>;

/** One item's line in English and German (`label` names it, `figure` is the rest: what stands where the model puts a figure). A sum that is not complete is said as such, never as the total. */
export function itemLine(row: TableRow, n: HierarchyNumberShown, start: string, yearStart: YearStart, style: NumberStyle): Both & { label: Both; figure: Both } {
  const scale = scaleOf(n.scale);
  // Step labels and units are typed by people too: cleaned like a name.
  const shown = { ...n, unit: n.unit ? safeName(n.unit) : n.unit };
  const value = (v: number) => (scale ? safeName(stepLabel(scale, v)) : formatValue(shown, v, style));
  const write = (de: boolean): string => {
    const say = (en: string, german: string) => (de ? german : en);
    const sum = row.hasBelow && n.addedUp ? row.sum : null;
    const parts: string[] = [];
    if (row.hasBelow && n.addedUp) {
      if (!sum) parts.push(say("no added-up figure you may see", "keine Summe, die Sie sehen dürfen"));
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
    return parts.join("; ");
  };
  const who = `${safeName(row.name)}, ${safeName(n.name)}`;
  const day = periodLabel(start, n.span, yearStart);
  const label = { en: `${who}, ${day}`, de: `${who}, ${germanPeriod(day)}` };
  const figure = { en: write(false), de: write(true) };
  return { en: `${label.en}: ${figure.en}`, de: `${label.de}: ${figure.de}`, label, figure };
}

/** The one figure of a row that can be compared: the complete added-up sum, or the own figure of an item with nothing below. Null where there is none, or only part of a sum. */
function comparable(row: TableRow, n: HierarchyNumberShown): number | null {
  if (n.scale && scaleOf(n.scale)) return null;
  if (row.hasBelow && n.addedUp) {
    const s = row.sum;
    return s && !s.updating && s.countIn !== null && s.countIn === s.countOf ? s.value : null;
  }
  return row.notApplicable ? null : row.own;
}

const written = (n: HierarchyNumberShown, style: NumberStyle) => (v: number) => formatValue({ ...n, unit: n.unit ? safeName(n.unit) : n.unit }, v, style);

/** An added-up row whose sum is not given to the asker: some part of it is out of their sight. */
const noSumSeen = (row: TableRow | undefined, n: HierarchyNumberShown): boolean => !!row && row.hasBelow && n.addedUp && !row.sum;

/** How a row changed against the period before, computed by Ziffr; where one of the two is not complete it says so instead of a difference. Null for a Rating Scale. */
export function changeLine(now: TableRow, before: TableRow | undefined, n: HierarchyNumberShown, starts: { now: string; before: string }, yearStart: YearStart, style: NumberStyle): Both | null {
  if (scaleOf(n.scale)) return null;
  const value = written(n, style);
  const cur = comparable(now, n);
  const prev = before ? comparable(before, n) : null;
  const [a, b] = [periodLabel(starts.now, n.span, yearStart), periodLabel(starts.before, n.span, yearStart)];
  const who = `${safeName(now.name)}, ${safeName(n.name)}`;
  const [da, db] = [germanPeriod(a), germanPeriod(b)];
  const label = { en: `${who}, ${a} against ${b}`, de: `${who}, ${da} im Vergleich zu ${db}` };
  if (cur === null || prev === null) {
    const missing = cur === null ? a : b;
    const unseen = noSumSeen(cur === null ? now : before, n);
    return {
      en: `${label.en}: no change can be told, ${unseen ? `no added-up figure you may see for ${missing}` : `${missing} has no complete figure`}`,
      de: `${label.de}: keine Veränderung möglich, für ${germanPeriod(missing)} gibt es keine ${unseen ? "Summe, die Sie sehen dürfen" : "vollständige Zahl"}`,
    };
  }
  const diff = Math.round((cur - prev) * 1e6) / 1e6;
  const pct = prev === 0 ? null : Math.round((diff / Math.abs(prev)) * 1000) / 10;
  const num = (de: boolean) => (pct === null ? "" : ` (${de ? Math.abs(pct).toFixed(1).replace(".", ",") + " %" : Math.abs(pct).toFixed(1) + "%"})`);
  const en = diff === 0 ? "unchanged" : `${diff > 0 ? "up" : "down"} ${value(Math.abs(diff))}${num(false)}`;
  const de = diff === 0 ? "unverändert" : `um ${value(Math.abs(diff))}${num(true)} ${diff > 0 ? "gestiegen" : "gesunken"}`;
  return { en: `${label.en}: ${value(cur)} against ${value(prev)}, ${en}`, de: `${label.de}: ${value(cur)} gegenüber ${value(prev)}, ${de}` };
}

/** Which of the items directly below has the highest figure, computed by Ziffr; says where not every figure is in. Null for fewer than two figures or a Rating Scale. */
export function highestLine(item: TableRow, below: readonly TableRow[], parent: string, n: HierarchyNumberShown, start: string, yearStart: YearStart, style: NumberStyle): Both | null {
  if (scaleOf(n.scale)) return null;
  // A sum that is not complete still says how much is there; it can only grow or change, so the line says "so far".
  const figures = below.flatMap((r) => {
    const v = r.hasBelow && n.addedUp ? (r.sum && !r.sum.updating ? r.sum.value : null) : r.notApplicable ? null : r.own;
    return v === null ? [] : [{ name: safeName(r.name), v }];
  });
  if (figures.length < 2) return null;
  const top = Math.max(...figures.map((f) => f.v));
  const names = figures.filter((f) => f.v === top).map((f) => f.name).join(", ");
  const final = below.every((r) => comparable(r, n) !== null || r.notApplicable);
  // Where the item's own sum is withheld, `below` may not be every item: the line speaks only of those the asker may see.
  const part = noSumSeen(item, n);
  const day = periodLabel(start, n.span, yearStart);
  const rest = `${safeName(n.name)}, ${day}`;
  const label = { en: `Highest directly below ${parent}${part ? " of those you may see" : ""}, ${rest}`, de: `Am höchsten direkt unter ${parent}${part ? " unter denen, die Sie sehen dürfen" : ""}, ${safeName(n.name)}, ${germanPeriod(day)}` };
  const value = written(n, style)(top);
  return {
    en: `${label.en}${final ? "" : " so far (not every figure is in)"}: ${names}, ${value}`,
    de: `${label.de}${final ? "" : " bisher (noch nicht alle Zahlen da)"}: ${names}, ${value}`,
  };
}

const dayText = (day: string, de: boolean): string => new Date(`${day}T00:00:00Z`).toLocaleDateString(de ? "de-DE" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** One thing that is missing below an item, with who is asked. The names are written here, for the asker's eyes only: they never reach the model or Memory. */
export function missingLine(cell: Missing["cells"][number], parent: string, number: string, period: string): Both {
  const path = cell.path.map(safeName).join(" / ");
  const head = `${parent}, ${number}, ${period}`;
  const label = { en: `Missing below ${head}`, de: `Fehlt unter ${parent}, ${number}, ${germanPeriod(period)}` };
  const say = (de: boolean): string => {
    const who = cell.who.map(safeName).join(", ");
    const asked = cell.sentBy === "people" ? `${de ? "gefragt ist" : "asked"} ${who}` : cell.sentBy === "feed" ? (de ? "wird von einem Feed geschickt" : "sent by a Feed") : de ? "niemand ist gefragt" : "nobody is asked";
    const held = cell.held === "waiting" ? (de ? ", wartet auf Freigabe" : ", waiting for approval") : cell.held === "rejected" ? (de ? ", zurückgewiesen" : ", rejected") : "";
    const due = cell.due ? `, ${de ? "fällig am" : "due"} ${dayText(cell.due, de)}` : "";
    return `${de ? label.de : label.en}: ${path}: ${asked}${due}${held}`;
  };
  return { en: say(false), de: say(true) };
}
