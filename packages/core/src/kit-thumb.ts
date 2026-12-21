// GLOSSARY: Pack, Sample Data, Preview, Dashboard Template, Deck Template. The small picture on the card of one of
// Ziffr's own Packs: a few tiles of its dashboard in their real views and the first content slide of its deck. Pure and
// made from the Pack's own public file and its Sample Data only; nothing of a Workspace is in it, so it is the same for
// everyone and may go to the browser as it is.
import { packSample } from "./pack-sample";
import { drawingOf, startFromPack } from "./pack-start";
import type { Pack } from "./pack";
import type { Metric, Slot } from "./types";

/** The views a card's tile draws. */
export type KitTileView = "number" | "line" | "bars" | "gauge" | "progress";

/** One tile of the small dashboard: a Metric of the Pack with its made-up numbers. */
export type KitTile = {
  view: KitTileView;
  label: string;
  unit: string; unit_position: Metric["unit_position"]; decimals: number;
  /** The last periods, oldest first. */
  values: number[];
  target: number | null;
};

/** A box on the small slide, in shares (0 to 1) of the slide. */
export type KitBox = { x: number; y: number; w: number; h: number; kind: "card" | "line" | "bars" | "bridge" | "rows" | "text" };

/** The deck's first content slide: its title and layout, in the Theme's colours where the Pack brings one. */
export type KitSlide = {
  title: string;
  boxes: KitBox[];
  /** For a Pack without a dashboard the slide is the whole picture: its key figures, drawn filled instead of the boxes. */
  figures: KitTile[];
  colors: { surface: string; ink: string; accent: string; rule: string } | null;
};

/** What a card's picture is drawn from; either part is null where the Pack has none. */
export type KitThumb = { tiles: KitTile[]; slide: KitSlide | null };

type Sample = ReturnType<typeof packSample>;
type Widget = { view: string; metricSlots?: number[]; slots?: number[] };
type Shape = { shape?: string; view?: string; x: number; y: number; w: number; h?: number; text?: string[]; element?: { kind?: string; text?: string[]; lead?: string; empty?: string; font?: string } };
type SlideDoc = { type?: string; kicker?: string; says?: string; slots?: number[]; options?: { cards?: number; side?: number; bridge?: boolean }; shapes?: Shape[]; cover?: boolean };
type DeckDoc = { slots: Slot[]; theme?: string; slides: SlideDoc[] };

const POINTS = 10;
const HEX = /^#[0-9a-fA-F]{6}$/;

/** The Metric and series a Slot is drawn with. */
function read(sample: Sample, ids: number[]) {
  const metric = sample.data.metrics.find((m) => m.id === ids[0]);
  if (!metric) return null;
  const values = (sample.data.series[metric.slug] ?? []).slice(-POINTS).map((p) => p.value).filter((v): v is number => typeof v === "number");
  return values.length ? { metric, values, target: sample.data.targets[metric.id]?.at(-1)?.value ?? null } : null;
}

/** Up to three tiles of the dashboard: a headline number, a second small one and a wide chart. `turn` picks which of the
 * dashboard's charts is the wide one, so that neighbouring cards differ. */
function tilesOf(widgets: Widget[], slots: Slot[], sample: Sample, turn: number): KitTile[] {
  const fills = sample.fills(slots);
  const all = widgets.flatMap((w) => {
    const at = (w.metricSlots ?? w.slots ?? [])[0];
    const got = at === undefined ? null : read(sample, fills[at] ?? []);
    return got && ["number", "line", "bars", "gauge", "progress"].includes(w.view) ? [{ view: w.view as KitTileView, ...got }] : [];
  });
  const charts = all.filter((t) => t.view === "line" || t.view === "bars");
  const wanted = turn % 2 ? "bars" : "line";
  const wide = charts.find((t) => t.view === wanted) ?? charts[0];
  const head = all.find((t) => t.view === "number" && t.metric !== wide?.metric) ?? all.find((t) => t !== wide);
  const free = (t: (typeof all)[number]) => t !== wide && t.metric !== head?.metric && t.metric !== wide?.metric;
  const second = all.find((t) => (t.view === "gauge" || t.view === "progress") && free(t)) ?? all.find((t) => t.view === "number" && free(t));
  return [head, second, wide].flatMap((t) => (t ? [tile(t, t.view)] : []));
}

/** A slide's sentence with its `{value:n}` and `{change:n}` filled from Sample Data; null when anything else is open. */
function fillTitle(text: string, slots: number[], fills: number[][], sample: Sample, write: (m: Metric, v: number) => string): string | null {
  const filled = text.replace(/\{(value|change):(\d+)\}/g, (all, what: string, n: string) => {
    const slot = slots[Number(n)];
    const got = slot === undefined ? null : read(sample, fills[slot] ?? []);
    if (!got) return all;
    const now = got.values.at(-1)!;
    const before = got.values.at(-2) ?? now;
    if (what === "value") return write(got.metric, now);
    const percent = before ? Math.round(((now - before) / Math.abs(before)) * 100) : 0;
    return percent < 0 ? `down ${-percent}%` : percent ? `up ${percent}%` : "unchanged";
  });
  return filled.includes("{") ? null : filled;
}

const tile = ({ metric, values, target }: NonNullable<ReturnType<typeof read>>, view: KitTileView): KitTile =>
  ({ view, label: metric.name, unit: metric.unit, unit_position: metric.unit_position, decimals: metric.decimals, values, target });

const PAGE = { w: 1280, h: 720 };
/** The boxes of a slide saved with shapes (deck templates of format 1 to 3). */
function shapeBoxes(shapes: Shape[]): KitBox[] {
  return shapes.flatMap((s): KitBox[] => {
    const at = { x: s.x / PAGE.w, y: s.y / PAGE.h, w: s.w / PAGE.w, h: (s.h ?? 40) / PAGE.h };
    // The title band is drawn by the title; small print is left out.
    if (at.y < 0.18 || at.y > 0.9) return [];
    const kind = s.element?.kind;
    const view = s.view;
    if (view === "line" || kind === "line") return [{ ...at, kind: "line" }];
    if (view === "bars" || kind === "columns" || kind === "bars") return [{ ...at, kind: "bars" }];
    if (s.shape === "widget" || kind === "figure" || kind === "box") return [{ ...at, kind: "card" }];
    if (s.shape === "text" || kind === "words") return [{ ...at, kind: "text" }];
    return [{ ...at, kind: "rows" }];
  });
}

/** The boxes of a described slide (format 4), which says its type and leaves the layout to Ziffr. */
function typedBoxes(s: SlideDoc): KitBox[] {
  if (s.type === "table") {
    const cards = Math.min(4, Math.max(2, s.options?.cards ?? 4));
    const w = (0.9 - 0.02 * (cards - 1)) / cards;
    return [...Array.from({ length: cards }, (_, i): KitBox => ({ x: 0.05 + i * (w + 0.02), y: 0.26, w, h: 0.26, kind: "card" })), { x: 0.05, y: 0.58, w: 0.9, h: 0.34, kind: "rows" }];
  }
  const side = s.options?.side ?? 0;
  const chart: KitBox = { x: 0.05, y: 0.26, w: side ? 0.62 : 0.9, h: 0.66, kind: s.options?.bridge ? "bridge" : "line" };
  return side ? [chart, ...Array.from({ length: Math.min(2, side) }, (_, i): KitBox => ({ x: 0.7, y: 0.26 + i * 0.34, w: 0.25, h: 0.3, kind: "card" }))] : [chart];
}

/** The deck's first slide after its cover, or null without a deck. */
function slideOf(pack: Pack, sample: Sample, write: (m: Metric, v: number) => string): KitSlide | null {
  const deck = (pack.contents.decks?.[0]?.template ?? null) as unknown as DeckDoc | null;
  if (!deck) return null;
  const slide = deck.slides.find((s, i) => i > 0 && !s.cover && s.type !== "cover");
  if (!slide) return null;
  const fills = sample.fills(deck.slots);
  const words = slide.shapes?.find((s) => s.shape === "text")?.text?.[0]
    ?? slide.shapes?.find((s) => s.element?.font === "heading")?.element?.empty;
  const metric = read(sample, fills[0] ?? [])?.metric.name ?? "";
  const title = (slide.says && fillTitle(slide.says, slide.slots ?? [], fills, sample, write))
    || words?.replace("{metric}", metric) || slide.kicker || pack.contents.decks![0]!.key;
  const colors = (pack.contents.themes?.find((t) => t.key === deck.theme)?.theme as { colors?: Record<string, unknown> } | undefined)?.colors;
  const hex = (name: string) => { const v = colors?.[name]; return typeof v === "string" && HEX.test(v) ? v : null; };
  const [surface, ink, accent, rule] = [hex("surface"), hex("ink"), hex("accent"), hex("rule")];
  // Three figures are what fits legibly; a chart under them is the first one's series.
  const figures = pack.contents.dashboards?.length ? [] : fills.flatMap((ids) => { const got = read(sample, ids ?? []); return got ? [tile(got, "number")] : []; }).slice(0, 3);
  return {
    title,
    figures,
    boxes: slide.shapes ? shapeBoxes(slide.shapes) : typedBoxes(slide),
    colors: surface && ink && accent && rule ? { surface, ink, accent, rule } : null,
  };
}

/** The picture of a bundled Pack's card. `write` writes a value into a slide's title in the Workspace's Number Style. */
export function kitThumb(pack: Pack, turn: number, write: (m: Metric, v: number) => string): KitThumb {
  const { sample: entries } = drawingOf({ ...startFromPack(pack), signed: true });
  const sample = packSample(entries.pack, entries.metrics);
  const dashboard = (pack.contents.dashboards?.[0]?.template ?? null) as unknown as { slots: Slot[]; widgets: Widget[] } | null;
  return { tiles: dashboard ? tilesOf(dashboard.widgets, dashboard.slots, sample, turn) : [], slide: slideOf(pack, sample, write) };
}
