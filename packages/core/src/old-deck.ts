// A Deck made with the old slide editor (GLOSSARY: Deck; spec 0069). Ziffr no longer draws one: it says so and lists the
// words somebody typed on its slides. Pure. The stored document is only read, never rewritten.
// Security: the document came from a browser or an imported file. Visibility: a slide that names any Metric the reader
// does not see is left out whole, because its words are written around those numbers; no value is ever filled in.
import { mapElementWords, type SlideElement } from "./slide-element";
import { SLIDE_PATTERN } from "./slide-figures";
import { richRuns, TEXT_SHAPE_TYPES } from "./slide-text";
import { keptShapes } from "./snapshot-parts";
import { allDeckMetricIds } from "./visibility";

/** The typed words of one slide of an old deck. */
export type OldDeckSlide = { title: string | null; lines: string[] };

type Rec = { id?: unknown; typeName?: unknown; type?: unknown; parentId?: unknown; x?: unknown; y?: unknown; index?: unknown; fromId?: unknown; toId?: unknown; props?: Record<string, unknown> | null };

const MAX_PARENTS = 50;
const MAX_LINES = 200;
const MAX_LINE = 2000;

const storeOf = (document: unknown): Record<string, Rec> | null => {
  const store = (document as { store?: unknown } | null)?.store;
  return store && typeof store === "object" && !Array.isArray(store) ? (store as Record<string, Rec>) : null;
};

const entries = (store: Record<string, Rec>) => Object.entries(store).filter((e): e is [string, Rec] => !!e[1] && typeof e[1] === "object");
const idOf = (key: string, r: Rec) => (typeof r.id === "string" ? r.id : key);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** The outermost frame each shape stands on, or null for a shape on no frame. */
function slideOfShapes(store: Record<string, Rec>): Map<string, string | null> {
  const shapes = new Map(entries(store).filter(([, r]) => r.typeName === "shape").map(([key, r]) => [idOf(key, r), r]));
  const out = new Map<string, string | null>();
  for (const [id, r] of shapes) {
    let slide = r.type === "frame" ? id : null;
    let at = r.parentId;
    for (let i = 0; i < MAX_PARENTS && typeof at === "string" && shapes.has(at); i++) {
      if (shapes.get(at)!.type === "frame") slide = at;
      at = shapes.get(at)!.parentId;
    }
    out.set(id, slide);
  }
  return out;
}

/** The document with only what one reader may have words of. A slide goes out whole or not at all: it is left out when
 * anything on it names a Metric `sees` refuses, or, unless `kept` is true, when it keeps a Snapshot's numbers. A shape
 * on no slide is judged on its own. `left` counts the slides left out. */
export function oldSlidesFor<T>(document: T, sees: (metricId: number) => boolean, kept: boolean): { document: T; left: number } {
  const store = storeOf(document);
  if (!store) return { document, left: 0 };
  const slideOf = slideOfShapes(store);
  const keeps = new Set(kept ? [] : keptShapes(document).flatMap((s) => [s.id, s.slideId ?? s.id]));
  const hidden = new Set<string>();
  for (const [key, r] of entries(store)) {
    if (r.typeName !== "shape") continue;
    const id = idOf(key, r);
    if (keeps.has(id) || !allDeckMetricIds({ store: { [key]: r } }, false).every(sees)) hidden.add(slideOf.get(id) ?? id);
  }
  // A slide marked as made from a Snapshot keeps numbers even with nothing left on it.
  if (!kept) for (const [key, r] of entries(store)) if (r.type === "frame" && (r as { meta?: { snapshot?: unknown } }).meta?.snapshot !== undefined) hidden.add(idOf(key, r));
  const gone = new Set<string>();
  for (const [id, slide] of slideOf) if (hidden.has(slide ?? id) || hidden.has(id)) gone.add(id);
  const keep = entries(store).filter(([key, r]) => !gone.has(idOf(key, r)) && !(r.typeName === "binding" && (gone.has(String(r.fromId)) || gone.has(String(r.toId)))));
  return { document: { ...(document as object), store: Object.fromEntries(keep) } as T, left: hidden.size };
}

/** A typed line as it is listed: a Placeholder becomes "…", never the number it stood for. */
const line = (text: string) => text.replace(SLIDE_PATTERN, "…").trim().slice(0, MAX_LINE);

/** The words typed on one shape: a text box, a box, note or arrow label, or a Slide Element. */
function wordsOf(r: Rec): string[] {
  const props = r.props ?? {};
  if (TEXT_SHAPE_TYPES.has(String(r.type))) {
    const rich = richRuns(props.richText);
    return rich.length ? rich : typeof props.text === "string" ? props.text.split("\n") : [];
  }
  if (r.type !== "ziffr-widget") return [];
  const out: string[] = [];
  try {
    const settings = (typeof props.settings === "string" ? JSON.parse(props.settings) : props.settings) as { element?: SlideElement } | null;
    if (settings?.element) mapElementWords(settings.element, (text) => (out.push(text), text));
  } catch {
    // Settings Ziffr cannot read hold no words it can list.
  }
  return out;
}

const byPlace = (a: Rec, b: Rec) => num(a.y) - num(b.y) || num(a.x) - num(b.x);

/** The typed words of an old deck's document, slide by slide from top to bottom, then those on no slide. Give it what
 * `oldSlidesFor` answered, never a stored document as it is. A slide nobody wrote on is not listed. */
export function oldDeckWords(document: unknown): OldDeckSlide[] {
  const store = storeOf(document);
  if (!store) return [];
  const slideOf = slideOfShapes(store);
  const shapes = entries(store).filter(([, r]) => r.typeName === "shape").map(([key, r]) => [idOf(key, r), r] as const);
  const on = (slide: string | null) => shapes.filter(([id]) => slideOf.get(id) === slide).sort((a, b) => byPlace(a[1], b[1])).flatMap(([, r]) => wordsOf(r)).map(line).filter((t) => t && t !== "…").slice(0, MAX_LINES);
  const frames = shapes.filter(([id, r]) => r.type === "frame" && slideOf.get(id) === id).sort((a, b) => byPlace(a[1], b[1]));
  const slides: OldDeckSlide[] = frames.map(([id, r]) => {
    const name = typeof r.props?.name === "string" ? line(r.props.name) : "";
    // The editor's own names ("Slide 3") are not words somebody typed.
    return { title: name && !/^(slide|frame)( \d+)?$/i.test(name) ? name : null, lines: on(id) };
  });
  return [...slides, { title: null, lines: on(null) }].filter((s) => s.title || s.lines.length);
}
