// From a Deck Template that lists Slide Types to a deck description (GLOSSARY: Deck Template, Slot, Slide Type, Deck
// Description; spec 0069). Pure: the filled Metrics stand where the Slots stood, a Total, a Breakdown or a Derived
// Metric brings the Metrics its slide also reads, and a slide those Metrics cannot carry is not made, with the reason
// in words. Only what the Metrics are decides that, never whether they have values yet.
// Visibility: a slide whose list would name a Metric the maker does not see is left out whole, and the reason says no
// more than that. The caller has checked that the maker sees every Metric that fills a Slot.
import { checkDeckDescription, DECK_DESCRIPTION_FORMAT, DECK_DESCRIPTION_LIMITS, type DeckDescription, type SlideType } from "@ziffr/pack/deck-description";
import type { DescribedDeckTemplateFile, DescribedTemplateSlide } from "@ziffr/pack/described-deck-template";
import { Refused } from "./actor";
import { formulaInputs } from "./formula";
import type { Metric } from "./types";

const L = DECK_DESCRIPTION_LIMITS;
/** The most figures a summary slide shows. */
const SUMMARY_METRICS = 4;
/** How deep a driver tree is drawn when the template says nothing. */
const TREE_LEVELS = 3;

/** What Ziffr says of one slide of a template: that it was not made, or that it shows less than was filled in.
 * `slide` counts the template's slides from 1. */
export type DeckMakingNote = { slide: number; type: SlideType; made: boolean; why: string };

const UNSEEN = "It reads a Metric you cannot see.";

/** The refusal of a template of which not one slide can be made. */
export class NoSlide extends Refused {
  constructor() {
    super("No slide of this Deck Template can be made from these Metrics.");
  }
}

type Source = Pick<Metric, "id" | "slug" | "name" | "formula" | "total" | "unit" | "period">;
type Listed = { metrics: number[]; trimmed?: string } | { cannot: string };

/** Whether a formula only adds and subtracts Metrics, each once: what a bridge can split into steps. */
function onlyAdds(formula: string): boolean {
  const named = [...formula.matchAll(/\{([a-z0-9-]+)\}/g)].map((m) => m[1]);
  return new Set(named).size === named.length && formula.replace(/\{[a-z0-9-]+\}/g, "").replace(/[\s+\-()]/g, "") === "";
}

/** Makes the description of a deck from a checked template and its fills (Metric ids by Slot, every Slot filled). */
export function describeFromTemplate(template: DescribedDeckTemplateFile, fills: readonly (readonly number[])[], metrics: readonly Source[], sees: (metricId: number) => boolean): { document: DeckDescription; notes: DeckMakingNote[] } {
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const bySlug = new Map(metrics.map((m) => [m.slug, m.id]));
  /** The ids a formula reads (a Total's formula names its parts), or null when one of them is gone. */
  const inputs = (m: Source): number[] | null => {
    const ids = formulaInputs(m.formula ?? "").map((slug) => bySlug.get(slug));
    return ids.every((id) => id !== undefined) ? (ids as number[]) : null;
  };
  const withInputs = (m: Source, none: string): Listed => {
    const read = inputs(m);
    if (!read) return { cannot: "It reads a Metric that is gone." };
    if (!read.length) return { cannot: none };
    // Before any reason that counts or describes them: of unseen inputs only that they are unseen is said.
    if (!read.every(sees)) return { cannot: UNSEEN };
    if (1 + read.length > L.metrics) return { cannot: `${m.name} is made of ${read.length} Metrics, and a slide takes ${L.metrics}, its own included.` };
    return { metrics: [m.id, ...read] };
  };

  function listed(slide: DescribedTemplateSlide): Listed {
    const slots = (slide.slots ?? []).map((n) => [...(fills[n] ?? [])]);
    const first = slots.map((ids) => ids[0]!);
    const subject = byId.get(first[0]!);
    const all = (max: number): Listed => {
      const ids = [...new Set(slots.flat())];
      return ids.length > max ? { metrics: ids.slice(0, max), trimmed: `It shows the first ${max} of ${ids.length} Metrics.` } : { metrics: ids };
    };
    switch (slide.type) {
      case "cover":
        return { metrics: [] };
      case "summary":
        return all(SUMMARY_METRICS);
      case "table":
      case "definitions":
      case "questions":
      case "review":
        return all(L.metrics);
      case "chart": {
        const ids = [...new Set(first)];
        const { part, reference, side, reads } = slide.options ?? {};
        if (!part && !reference && !side) return { metrics: ids };
        if (ids.length !== first.length) return { cannot: "A chart with a part, a reference or figures beside it needs a different Metric for each." };
        // Only what shares the chart's scale must share its unit; the figures beside it are their own.
        const [main, ...others] = ids.slice(0, ids.length - (side ?? 0) - (reads ?? 0)).map((id) => byId.get(id)!);
        const odd = others.find((m) => m.unit !== main!.unit || m.period !== main!.period);
        return odd ? { cannot: `${odd.name} has another unit or period than ${main!.name}, so one chart cannot hold both.` } : { metrics: ids };
      }
      case "gap-table": {
        if (slide.options?.total) {
          if (!subject!.total) return { cannot: `${subject!.name} is not a Total, so it has no parts to compare.` };
          return withInputs(subject!, `${subject!.name} has no part yet.`);
        }
        const [a, b] = first.map((id) => byId.get(id)!);
        if (a!.id === b!.id) return { cannot: "A gap table needs two different Metrics." };
        const calculated = [a!, b!].find((m) => m.formula);
        return calculated ? { cannot: `${calculated.name} is calculated, so it has no Breakdown to compare.` } : { metrics: [a!.id, b!.id] };
      }
      case "bridge": {
        if (subject!.total) return withInputs(subject!, `${subject!.name} has no part yet.`);
        if (!subject!.formula) return { metrics: [subject!.id] };
        if (!(inputs(subject!) ?? []).every(sees)) return { cannot: UNSEEN };
        if (!onlyAdds(subject!.formula)) return { cannot: `${subject!.name} is not calculated by adding and subtracting alone, so its change cannot be split.` };
        return withInputs(subject!, `${subject!.name} reads no other Metric.`);
      }
      case "mosaic":
        return subject!.formula ? { cannot: `${subject!.name} is calculated, so it has no Breakdown to draw.` } : { metrics: [subject!.id] };
      case "driver-tree": {
        if (!subject!.formula || subject!.total) return { cannot: `${subject!.name} is not a Derived Metric, so it has no drivers.` };
        const top = withInputs(subject!, `${subject!.name} reads no other Metric.`);
        if ("cannot" in top) return top;
        // Deeper levels: what the inputs themselves are made of, as far as the slide has room for each group whole.
        let tree = top.metrics;
        let level = tree.slice(1);
        for (let depth = 2; depth < (slide.options?.levels ?? TREE_LEVELS); depth++) {
          const next: number[] = [];
          for (const id of level) {
            const more = (inputs(byId.get(id)!) ?? []).filter((x) => !tree.includes(x));
            if (!more.length || tree.length + more.length > L.metrics || !more.every(sees)) continue;
            tree = [...tree, ...more];
            next.push(...more);
          }
          level = next;
        }
        return { metrics: tree };
      }
    }
  }

  const notes: DeckMakingNote[] = [];
  const slides: Record<string, unknown>[] = [];
  const add = (type: SlideType, ids: number[], slide?: DescribedTemplateSlide) =>
    slides.push({
      type, id: `sl_${slides.length + 1}`, metrics: ids, options: { ...slide?.options }, headline: slide?.headline ?? null, hidden: false,
      ...(slide?.kicker ? { kicker: slide.kicker } : {}),
      // Its figures count the slide's Slots, so it stands only where each Slot is one Metric.
      ...(slide?.says && ids.length === (slide.slots?.length ?? 0) ? { says: slide.says } : {}),
      answers: (slide?.questions ?? []).map((question) => ({ question, text: "", writtenOn: null })),
    });
  template.slides.forEach((slide, i) => {
    const got = listed(slide);
    const why = "cannot" in got ? got.cannot : got.metrics.every(sees) ? null : UNSEEN;
    if (why !== null || "cannot" in got) return notes.push({ slide: i + 1, type: slide.type, made: false, why: why! });
    add(slide.type, got.metrics, slide);
    if (got.trimmed) notes.push({ slide: i + 1, type: slide.type, made: true, why: got.trimmed });
  });
  if (!slides.some((s) => s.type !== "cover")) throw new NoSlide();
  if (template.about !== false) add("about", []);
  const checked = checkDeckDescription({ format: DECK_DESCRIPTION_FORMAT, design: template.design ?? "band", emphasis: template.emphasis ?? "strong", slides, ...Object.fromEntries((["accent", "art", "topic", "subtitle"] as const).flatMap((k) => (template[k] ? [[k, template[k]]] : []))) });
  if (!checked.ok) throw new Refused("No deck can be made from this Deck Template.");
  return { document: checked.value, notes };
}
