// The Snapshot Parts of a deck Ziffr makes (GLOSSARY: Snapshot Part, Snapshot, Deck, Share; specs 0061 and 0069): what
// one person is given for each `snapshot` slide. The stored slide holds only the Snapshot's id and the Widget it kept.
// Security: a deck's Share opens nothing here. Each slide asks again, for this person, exactly what opening the Snapshot
// asks (shownForReader): the dashboard, a shown Snapshot and, of it, every Metric the part draws as they may see it now.
// Never `asPerson`: files are made from the same answer, so the offered numbers a copy kept are never given.
import type { SlideDescription, SlideOptions } from "@ziffr/pack/deck-description";
import { DECK_DESCRIPTION_LIMITS, isTypedLine } from "@ziffr/pack/deck-description";
import type { Actor } from "./actor";
import { widgetSlide } from "./deck-edits";
import type { MissingShown } from "./missing-rules";
import { SNAPSHOT_PART_LIMITS } from "./snapshot-parts";
import { shownForReader, type ShownSnapshot } from "./snapshots";
import type { CanvasData, Widget } from "./types";
import { holdsRating } from "./rating-widget-guard";
import { widgetMetricIds } from "./widget-metrics";

/** How a Snapshot Part is drawn: as a chart or a table of the Metrics its Widget keeps. */
export type KeptForm = { type: "chart" | "table"; metrics: number[]; options: SlideOptions["chart"] | SlideOptions["table"]; title: string | null };

/** Whether a Widget of a Snapshot shows a Rating (a Goal tile, or any Metric of kind rating): a chart or table would draw its Steps as raw numbers. */
export function showsRating(s: ShownSnapshot, widget: Widget): boolean {
  const ids = widgetMetricIds(widget.metric_ids ?? [], widget.settings);
  return holdsRating(widget.template) || ids.some((id) => s.data.metrics.find((m) => m.id === id)?.kind === "rating");
}

/** The form of one Widget of a Snapshot, or null where it makes no slide for this person: it draws no Metric, more than
 * a slide lists, one they do not get of the Snapshot, or a Rating (a Goal tile has no slide form: its Steps are no numbers). */
export function keptForm(s: ShownSnapshot, widget: Widget): KeptForm | null {
  const ids = widgetMetricIds(widget.metric_ids ?? [], widget.settings);
  const held = new Set(s.data.metrics.map((m) => m.id));
  if (showsRating(s, widget)) return null;
  if (!ids.length || ids.length > DECK_DESCRIPTION_LIMITS.metrics || !ids.every((id) => held.has(id))) return null;
  const title = String(widget.title ?? "").trim();
  const slide = widgetSlide({ template: widget.template, title: "" }, ids, "sl_kept");
  return {
    type: slide.type as KeptForm["type"], metrics: slide.metrics, options: slide.options as KeptForm["options"],
    title: title && title.length <= DECK_DESCRIPTION_LIMITS.headline && isTypedLine(title) ? title : null,
  };
}

/** What a person gets for one `snapshot` slide: its form and the Snapshot it comes from, or that it was deleted. */
export type KeptSlideRead = { deleted: true } | { deleted: false; form: KeptForm; snapshot: ShownSnapshot };

/** The `snapshot` slides of these the actor may be shown, by slide id. One that is missing is not theirs to see: its
 * headline stays behind with it. At most as many Snapshots are opened as a deck may draw. */
export async function readKeptSlides(actor: Actor, slides: readonly SlideDescription[]): Promise<Map<string, KeptSlideRead>> {
  const kept = slides.filter((s): s is SlideDescription<"snapshot"> => s.type === "snapshot");
  const ids = [...new Set(kept.map((s) => s.snapshot.id))].slice(0, SNAPSHOT_PART_LIMITS.snapshots);
  const opened = new Map(await Promise.all(ids.map(async (id) => [id, await shownForReader(actor, id, { noGoals: true })] as const)));
  return new Map(kept.flatMap((slide): [string, KeptSlideRead][] => {
    const s = opened.get(slide.snapshot.id);
    if (s === "deleted") return [[slide.id, { deleted: true }]];
    const widget = s?.widgets.find((w) => w.id === slide.snapshot.part);
    const form = s && widget ? keptForm(s, widget) : null;
    return s && form ? [[slide.id, { deleted: false, form, snapshot: s }]] : [];
  }));
}

/** What a drawing needs of one Snapshot Part: its form, the kept numbers of its Metrics only, and what they are as of. */
export type KeptDrawn = KeptForm & { data: CanvasData; name: string; label: string; takenAt: string; interim: boolean; /** What it was taken without, for this reader; null when nothing. */ missing: MissingShown | null };
