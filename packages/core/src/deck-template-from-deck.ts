// From a Deck Description back to a Deck Template that lists Slide Types (GLOSSARY: Deck Template, Slot, Slide Type,
// Deck Description; spec 0069, ziffr.deck-template/4): the reverse of deck-template-slides.ts. Pure, so the save dialog
// shows what the core will keep.
// Visibility: the whole team reads a Deck Template and a Pack takes it elsewhere. So the file holds no Metric id, no
// value, no date and no person: every Metric becomes a Slot named "Metric N" unless the person names it, answers are
// never kept (the format has no place for them), and own headlines, numbers, Metric names and Breakdown row names in
// the words stay behind unless the person keeps them. The caller has checked that the person sees every Metric the
// description lists.
import type { DeckDescription, SlideDescription } from "@ziffr/pack/deck-description";
import { checkDescribedDeckTemplateFileValue, DECK_TEMPLATE_FORMAT_4, type DescribedDeckTemplateFile, type DescribedTemplateSlide } from "@ziffr/pack/described-deck-template";
import type { Slot } from "./types";
import { typedWords } from "./typed-words";

/** The options of a slide that are words a person reads. */
const WORD_OPTIONS = ["rest", "ask", "left", "right", "next"];

/** Whether a Deck Template file takes a slide, or words of the file, as they are. */
const takes = (slide: object, slots: number, file: object = {}) =>
  checkDescribedDeckTemplateFileValue({ format: DECK_TEMPLATE_FORMAT_4, name: "x", slots: Array.from({ length: Math.max(slots, 1) }, () => ({ label: "x" })), ...file, slides: [slide] }).ok;

/** The Metrics of a slide that are its Slots. A bridge, a driver tree and a Total's gap table list what their first
 * Metric is made of; making the deck brings those again, so only the first is a Slot. */
const slotMetrics = (s: SlideDescription): number[] =>
  s.type === "bridge" || s.type === "driver-tree" || (s.type === "gap-table" && (s.options as { total?: boolean }).total) ? s.metrics.slice(0, 1) : s.metrics;

/** What saving a made deck as a Deck Template keeps. `names` are the Metrics' and Breakdown rows' names to look for in
 * the words. `typed` is what was typed and found, which stays behind unless `keep`. */
export function toDescribedTemplate(description: DeckDescription, opts: { names?: readonly string[]; labels?: readonly string[]; keep?: boolean } = {}) {
  const names = [...new Set((opts.names ?? []).map((n) => n.trim()))].filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
  const ids: number[] = [];
  const typed: string[] = [];
  const notices: string[] = [];
  let refused = 0;
  const words = (text: string) => {
    const t = typedWords(text, names);
    typed.push(...t.found);
    return opts.keep ? text : t.text;
  };

  // A Snapshot Part never goes into a Deck Template: its numbers are only for who may open the Snapshot (spec 0061).
  // Nor does a Section's slide: its cards name Metrics by id. Its Dashboard is what can become a template.
  const shown = description.slides.filter((s): s is Exclude<SlideDescription, { type: "snapshot" | "section" | "section-summary" }> => !s.hidden && s.type !== "about" && s.type !== "snapshot" && s.type !== "section" && s.type !== "section-summary");
  const slides: DescribedTemplateSlide[] = [];
  let unasked = 0;
  for (const s of shown) {
    const slots = slotMetrics(s).map((id) => (ids.includes(id) ? ids.indexOf(id) : ids.push(id) - 1));
    const options = Object.fromEntries(Object.entries(s.options as Record<string, unknown>).filter(([k]) => !WORD_OPTIONS.includes(k)));
    let slide = { type: s.type, ...(slots.length ? { slots } : {}), ...(Object.keys(options).length ? { options } : {}) } as DescribedTemplateSlide;
    // Words are added one at a time: one a template cannot hold (a web address, markup) stays behind by itself.
    const add = (next: DescribedTemplateSlide) => {
      if (takes(next, ids.length)) slide = next;
      else refused++;
    };
    for (const question of s.answers.map((a) => words(a.question)).filter(Boolean)) {
      const next = { ...slide, questions: [...(slide.questions ?? []), question] };
      add(next);
    }
    if (s.type === "questions" && !slide.questions) {
      unasked++;
      continue;
    }
    for (const [key, value] of Object.entries(s.options as Record<string, unknown>))
      if (WORD_OPTIONS.includes(key) && typeof value === "string") add({ ...slide, options: { ...slide.options, [key]: words(value) } } as DescribedTemplateSlide);
    if (s.kicker) add({ ...slide, kicker: words(s.kicker) });
    // Its figures count the slide's Slots, so it stands only where each Metric is a Slot.
    if (s.says && slots.length === s.metrics.length) add({ ...slide, says: words(s.says) });
    if (s.headline) {
      typed.push(s.headline);
      if (opts.keep) add({ ...slide, headline: s.headline });
    }
    slides.push(slide);
  }

  const about = description.slides.some((s) => s.type === "about" && !s.hidden);
  const head: Record<string, string> = {};
  for (const key of ["topic", "subtitle"] as const) {
    const value = description[key] && words(description[key]);
    if (!value) continue;
    if (takes({ type: "cover" }, 0, { [key]: value })) head[key] = value;
    else refused++;
  }

  const slots: Slot[] = ids.map((id, i) => {
    const typedLabel = opts.labels?.[i]?.trim();
    const label = typedLabel && takes({ type: "cover" }, 0, { slots: [{ label: typedLabel }] }) ? typedLabel : ids.length === 1 ? "Metric" : `Metric ${i + 1}`;
    return { label, multiple: false, exampleIds: [id] };
  });

  const parts = description.slides.filter((s) => s.type === "snapshot").length;
  if (parts) notices.push(parts === 1 ? "The slide of a Snapshot is left out: a Deck Template keeps no Snapshot." : `The ${parts} slides of Snapshots are left out: a Deck Template keeps no Snapshot.`);
  const sections = description.slides.filter((s) => s.type === "section").length;
  if (sections) notices.push(sections === 1 ? "The slide of a Section is left out: save its dashboard as a template to keep its layout." : `The ${sections} slides of Sections are left out: save their dashboard as a template to keep its layout.`);
  const hidden = description.slides.filter((s) => s.hidden && s.type !== "about" && s.type !== "snapshot" && s.type !== "section" && s.type !== "section-summary").length;
  if (hidden) notices.push(hidden === 1 ? "The hidden slide is left out." : `The ${hidden} hidden slides are left out.`);
  if (description.slides.some((s) => s.answers.some((a) => a.text))) notices.push("Answers are never kept in a Deck Template. Its questions are.");
  if (unasked) notices.push("A slide of questions without a question is left out.");
  if (refused) notices.push("Words with a web address or markup are left out.");
  if (typed.length && !opts.keep) notices.push("Your own headlines, and numbers and names typed into the words, are left out.");

  const made = {
    format: DECK_TEMPLATE_FORMAT_4,
    name: "Deck Template",
    slots: slots.map((s) => ({ label: s.label })),
    design: description.design,
    emphasis: description.emphasis,
    ...(description.accent ? { accent: description.accent } : {}),
    ...(description.art ? { art: description.art } : {}),
    ...head,
    ...(about ? {} : { about: false }),
    slides,
  } as DescribedDeckTemplateFile;
  return { slots, made, notices, typed };
}

/** The file under the name and description the person gave; either stays "Deck Template" or nothing when a file cannot
 * hold it (a web address, markup). */
export function namedTemplateFile(made: DescribedDeckTemplateFile, name: string, description: string): DescribedDeckTemplateFile {
  const named = takes({ type: "cover" }, 0, { name }) ? { ...made, name } : made;
  return description && takes({ type: "cover" }, 0, { description }) ? { ...named, description } : named;
}
