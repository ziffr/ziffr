// Peer standing (spec 0097, ticket 2; GLOSSARY: Peer standing, Takeaway, Peers, Place): what Ziffr says about a standing. One
// sentence in the Metric's own words ("In Q3 2026, NRR runs from 94 % (Beta) to 118 % (Acme). The middle is 105 %; ..."), the cases
// around it (a small group, a tie, a peer without a value, a far-off peer), one footer that says what the comparison does not
// show, and the picture above it (peers by place, a line at the middle, the middle half shaded). Pure.
//
// What it says plainly (the careful stance of spec 0041): this compares what was reported, it is arithmetic and not an estimate,
// so it has no strength word and no range of its own; it does not show that the numbers are defined the same way, and it does
// not weigh size (a percentage of a tiny base counts like one of a large base). Places follow the Metrics' own direction.
//
// Visibility (AGENTS.md rule 3): it is written only from a `StandingResult`, which holds each peer's name, value and place and
// nothing else. The Takeaway and its chart carry no id, formula or slug. The English words are here, with the feature, rather than
// in the core's wording table; a test holds them to the same forbidden words.
import { formatValue } from "@ziffr/core/format";
import { periodLabel, type Span } from "@ziffr/core/periods";
import type { ChartUnit, RankedChart } from "@ziffr/core/result-chart";
import { emptyTakeaway, listOf, refusalTakeaway, type NumberRow, type Takeaway, type TakeawayContext } from "@ziffr/core/takeaways/takeaway";
import type { StandingRefusal, StandingResult } from "./standing";

/** The name of the Method under Show the numbers. */
export const STANDING_METHOD = "Where each stands";

const WORDS = {
  range: "In {period}, {name} runs from {low} ({lowNames}) to {high} ({highNames}).",
  same: "In {period}, all {counted} peers have the same {name}, {value}. They share 1st place.",
  middle: " The middle is {middle}.",
  "middle-half": " The middle is {middle}; the middle half lies between {q1} and {q3}.",
  places: " {best}; {worst}.",
  "place-one": "{names} is {place} of {counted}",
  "place-shared": "{names} share {place} of {counted}",
  "far-one": "{names} is far from the other peers. Without it, the middle would be {without}.",
  "far-many": "{names} are far from the other peers. Without them, the middle would be {without}.",
  "note-small": "With fewer than 5 peers only the lowest, the highest, the middle and the places are given: quarters of so few numbers would mean little.",
  "note-tied": "Peers with the same value share a place.",
  "note-no-value-one": "{names} has no value in {period} and is left out. Nothing is filled in.",
  "note-no-value-many": "{names} have no value in {period} and are left out. Nothing is filled in.",
  basis: "{counted} of {picked} picked {peersOf|picked}, compared by reported value in {period}",
  "assume-higher": "A higher value is better, so the highest value is 1st.",
  "assume-lower": "A lower value is better, so the lowest value is 1st.",
  "assume-size": "Size is not taken into account: a percentage of a small base counts like one of a large base.",
  footer: "This compares what was reported. It does not show that the numbers are defined the same way.",
  "n-lowest": "Lowest",
  "n-highest": "Highest",
  "n-middle": "Middle",
  "n-half": "Middle half",
  "n-half-text": "{q1} to {q3}",
  "n-period": "Period",
  "n-peers": "Peers used",
  "n-peers-text": "{counted} of {picked}",
  "n-peer": "{value}, {place} of {counted}",
  "n-peer-shared": "{value}, shares {place} of {counted}",
  "n-no-value": "no value",
  "n-over": "{name}, by period",
  "o-place": "{period}: {place} of {counted}",
  "o-shared": "{period}: shares {place} of {counted}",
  "o-none": "{period}: no value",
  "o-few": "{period}: too few values to compare",
} as const;
type Key = keyof typeof WORDS;
type Slots = Record<string, string | number>;

/** All the English wording of this Takeaway, for the test that holds it to the forbidden words. */
export const STANDING_WORDS: Readonly<Record<string, string>> = WORDS;

// {name} fills with the slot; {peersOf|n} is "peer" for 1 and "peers" otherwise.
function say(key: Key, slots: Slots = {}): string {
  return WORDS[key].replace(/\{(\w+)(?:\|(\w+))?\}/g, (_, name: string, count?: string) => (name === "peersOf" ? (slots[count as string] === 1 ? "peer" : "peers") : String(slots[name])));
}

/** English ordinal of a place: 1st, 2nd, 3rd, 4th, 11th, 21st. */
export function ordinal(n: number): string {
  const tail = n % 100;
  if (tail >= 11 && tail <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

const near = (v: number, d: number) => Math.abs(Number(v.toFixed(d)) - v) <= 1e-9 * Math.max(1, Math.abs(v));

/** The decimals the Metric shows, widened until no value other than 0 reads as 0 (as the other Takeaways write the same numbers), up to 15. */
function baseDecimals(unit: ChartUnit, values: number[]): number {
  let d = unit.decimals;
  while (d < 15 && values.some((x) => x !== 0 && Math.abs(x) * 10 ** d < 0.5)) d++;
  return d;
}

/** Whether a standing has a number to say: it never says a rounded middle or quarter as if it were exact (up to 2 decimals more than the values have). */
function writer(unit: ChartUnit, values: number[], ctx: TakeawayContext) {
  const base = baseDecimals(unit, values);
  return (v: number) => {
    let d = base;
    while (d < base + 2 && !near(v, d)) d++;
    return formatValue({ unit: unit.unit, unit_position: unit.unit_position, decimals: d }, v, ctx.style);
  };
}

const placeOf = (names: string[], place: number, counted: number, ctx: TakeawayContext) =>
  names.length === 1 ? say("place-one", { names: names[0], place: ordinal(place), counted }) : say("place-shared", { names: listOf(names, ctx), place: ordinal(place), counted });

/** The picture of a standing: the peers with a value, best first, with the middle and, from 5 peers, the middle half. */
export function standingChart(r: StandingResult, unit: ChartUnit): RankedChart {
  return {
    kind: "ranked",
    unit,
    rows: r.places.filter((p): p is typeof p & { value: number; place: number } => p.value !== null && p.place !== null).map((p) => ({ label: p.name, value: p.value, place: p.place })),
    middle: r.middle,
    half: r.quartiles ? { lo: r.quartiles.q1, hi: r.quartiles.q3 } : null,
  };
}

// Each peer's place in this period and the ones before (the table over time): from final values only, each period worked out on its own
// with the same peers, so a peer with no value or a period with too few says so and nothing is filled in. Names and places, never an id.
function overTime(now: StandingResult, earlier: { period: string; result: StandingResult | StandingRefusal }[], span: Span, ctx: TakeawayContext): NumberRow[] {
  if (earlier.length === 0) return [];
  const label = (period: string) => periodLabel(period, span, ctx.yearStart ?? 1);
  const at = (period: string, r: StandingResult | StandingRefusal, id: string) => {
    if (r.kind === "refusal") return say("o-few", { period: label(period) });
    const p = r.places.find((x) => x.id === id);
    if (!p || p.value === null || p.place === null) return say("o-none", { period: label(period) });
    return say(p.tied ? "o-shared" : "o-place", { period: label(period), place: ordinal(p.place), counted: r.counted });
  };
  return now.places.map((p) => ({ label: say("n-over", { name: p.name }), text: [at(now.period, now, p.id), ...earlier.map((e) => at(e.period, e.result, p.id))].join("; ") }));
}

/**
 * The Takeaway of a standing: `measure` is the name and unit of what the peers measure ("NRR", in %), `span` the period they share.
 * A refusal says what is wrong and carries no number. An answer holds only names, values and places, never an id.
 */
export function standingTakeaway(result: StandingResult | StandingRefusal, measure: ChartUnit, span: Span, ctx: TakeawayContext, earlier: { period: string; result: StandingResult | StandingRefusal }[] = []): Takeaway {
  if (result.kind === "refusal") return refusalTakeaway(STANDING_METHOD, [result.reason]);
  const valued = result.places.filter((p) => p.value !== null);
  const text = writer(measure, [...valued.map((p) => p.value!), result.middle, ...(result.quartiles ? [result.quartiles.q1, result.quartiles.q3] : [])], ctx);
  const period = periodLabel(result.period, span, ctx.yearStart ?? 1);
  const { counted, picked } = result;
  const same = result.lowest.value === result.highest.value;
  const [low, high, middle] = [text(result.lowest.value), text(result.highest.value), text(result.middle)];
  const [q1, q3] = result.quartiles ? [text(result.quartiles.q1), text(result.quartiles.q3)] : ["", ""];

  const best = valued.filter((p) => p.place === 1).map((p) => p.name);
  const worstPlace = valued[valued.length - 1].place!;
  const worst = valued.filter((p) => p.place === worstPlace).map((p) => p.name);
  const sentence = same
    ? say("same", { period, counted, name: measure.name, value: low })
    : say("range", { period, name: measure.name, low, lowNames: listOf(result.lowest.names, ctx), high, highNames: listOf(result.highest.names, ctx) }) +
      (result.quartiles ? say("middle-half", { middle, q1, q3 }) : say("middle", { middle })) +
      say("places", { best: placeOf(best, 1, counted, ctx), worst: placeOf(worst, worstPlace, counted, ctx) });

  const without = result.farOff.length > 0 ? text(result.farOff[0].middleWithout) : "";
  const noValue = result.places.filter((p) => p.value === null).map((p) => p.name);
  const figures = same
    ? [{ label: "Value", value: result.lowest.value, text: low }]
    : [
        { label: say("n-lowest"), value: result.lowest.value, text: low },
        { label: say("n-highest"), value: result.highest.value, text: high },
        { label: say("n-middle"), value: result.middle, text: middle },
        ...(result.quartiles ? [{ label: say("n-half"), value: result.quartiles.q1, text: q1 }, { label: say("n-half"), value: result.quartiles.q3, text: q3 }] : []),
      ];
  const tiedAny = valued.some((p) => p.tied);
  return {
    ...emptyTakeaway(STANDING_METHOD),
    kind: "answer",
    sentence,
    basis: say("basis", { counted, picked, period }),
    assumptions: [say(result.polarity === "higher" ? "assume-higher" : "assume-lower"), say("assume-size")],
    cautions: result.farOff.length > 0 ? [say(result.farOff.length === 1 ? "far-one" : "far-many", { names: listOf(result.farOff.map((f) => f.name), ctx), without })] : [],
    notes: [
      ...(result.quartiles || same ? [] : [say("note-small")]),
      ...(tiedAny && !same ? [say("note-tied")] : []),
      ...(noValue.length > 0 ? [say(noValue.length === 1 ? "note-no-value-one" : "note-no-value-many", { names: listOf(noValue, ctx), period })] : []),
    ],
    footer: say("footer"),
    figures,
    numbers: [
      { label: say("n-period"), text: period },
      { label: say("n-peers"), text: say("n-peers-text", { counted, picked }) },
      { label: say("n-lowest"), text: low },
      { label: say("n-middle"), text: middle },
      ...(result.quartiles ? [{ label: say("n-half"), text: say("n-half-text", { q1, q3 }) }] : []),
      { label: say("n-highest"), text: high },
      ...overTime(result, earlier, span, ctx),
      ...result.places.map((p) => ({ label: p.name, text: p.value === null ? say("n-no-value") : say(p.tied ? "n-peer-shared" : "n-peer", { value: text(p.value), place: ordinal(p.place!), counted }) })),
    ],
    ...(ctx.charts ? { chart: [standingChart(result, measure)] } : {}),
  };
}
