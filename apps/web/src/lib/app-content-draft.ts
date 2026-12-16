// The pure parts of the live App Content editor (GLOSSARY: App Content, Theme; spec 0121, ticket #3240): the colour pairs of a
// Theme that must stay readable, the plain notes about those that are not, the one calm cause per note, and the two ways to
// move colours: "Fix it for me" (nearest readable shade) and "keep matching colours in step" (never moves a colour the person
// set by hand). Same approach as `app-look-draft.ts` for Ziffr's own screens. These notes only advise: a Theme has always
// saved as written, and a saved Theme keeps its shape. Nothing here reads the DOM or writes a Theme; the result goes through
// the same `saveTheme` as before, where the core cleans it again. Decks, slides and PowerPoint code are not touched.
import { contrastRatio, mixHex } from "@ziffr/pack/theme-dark";
import type { ThemeTokens } from "@ziffr/core/types";

/** A colour of a Theme that can be named: its key (`ink`, `data.0`) and the plain label. */
const SINGLE = { canvas: "Behind the cards", surface: "Cards and slides", ink: "Text and values", muted: "Labels and axes", rule: "Lines and grid", accent: "Highlight", good: "Good", bad: "Bad", band: "Target band" } as const;
/** The keys of the single colours. */
export type ContentColour = keyof typeof SINGLE;

/** The plain label of a colour key ("Text and values", "Data colour 2"). */
export function contentLabel(key: string): string {
  if (key.startsWith("data.")) return `Data colour ${Number(key.slice(5)) + 1}`;
  return (SINGLE as Record<string, string>)[key] ?? key;
}

const HEX6 = /^#[0-9A-F]{6}$/i;

/** The colour at a key, or undefined. */
export function colourAt(t: ThemeTokens, key: string): string | undefined {
  if (key.startsWith("data.")) return t.data[Number(key.slice(5))];
  const v = (t as unknown as Record<string, unknown>)[key];
  return typeof v === "string" ? v : undefined;
}

/** The Theme's colours with one changed. */
export function withColour(t: ThemeTokens, key: string, value: string): ThemeTokens {
  if (key.startsWith("data.")) { const i = Number(key.slice(5)); return { ...t, data: t.data.map((c, j) => (j === i ? value : c)) }; }
  return { ...t, [key]: value };
}

/** The pairs that must read: text on cards and behind them 4.5 to 1; coloured values, lines of data and the highlight 3 to 1. */
export function contentPairs(t: ThemeTokens): [string, string, number][] {
  return [
    ["ink", "surface", 4.5], ["muted", "surface", 4.5], ["ink", "canvas", 4.5], ["muted", "canvas", 4.5], ["ink", "band", 4.5],
    ["accent", "surface", 3], ["good", "surface", 3], ["bad", "surface", 3],
    ...t.data.map((_, i): [string, string, number] => [`data.${i}`, "surface", 3]),
  ];
}

/** A pair that reads badly: which colours, how badly, and the sentence for the person. */
export type ContentNote = { names: [string, string]; need: number; ratio: number; sentence: string };
const ratioText = (r: number) => (Math.floor(r * 10) / 10).toFixed(1);

/** The pairs of a Theme that fail, in plain words. A colour that is not a six-digit hex has no notes (the core refuses it). */
export function contentNotes(t: ThemeTokens): ContentNote[] {
  const out: ContentNote[] = [];
  for (const [fg, bg, need] of contentPairs(t)) {
    const a = colourAt(t, fg), b = colourAt(t, bg);
    if (!a || !b || !HEX6.test(a) || !HEX6.test(b)) continue;
    const ratio = contrastRatio(a, b);
    if (ratio >= need) continue;
    out.push({ names: [fg, bg], need, ratio, sentence: `"${contentLabel(fg)}" ${need >= 4.5 ? "is too faint" : "does not stand out enough"} against "${contentLabel(bg)}" (${ratioText(ratio)} to 1, needs ${need}).` });
  }
  return out;
}

/** The colour a person changed that some notes come from, with one calm sentence and the technical ones. */
export type ContentCause = { name: string; sentence: string; details: string[] };

/** The notes grouped by the colour that caused them: the one set by hand (`pinned`) if exactly one of a pair is, else the
 * text-side colour. One calm sentence each, with no ratios. */
export function contentCauses(notes: readonly ContentNote[], pinned: ReadonlySet<string> = new Set()): ContentCause[] {
  const by = new Map<string, ContentCause>();
  for (const n of notes) {
    const [fg, bg] = n.names;
    const name = pinned.has(bg) && !pinned.has(fg) ? bg : fg;
    const c = by.get(name) ?? { name, sentence: `"${contentLabel(name)}" is hard to read against some of the other colours.`, details: [] };
    c.details.push(n.sentence);
    by.set(name, c);
  }
  return [...by.values()];
}

/** The colour moved toward white or black by `step` (0 to 1). */
const shade = (hex: string, dir: "light" | "dark", step: number) => mixHex(dir === "light" ? "#FFFFFF" : "#000000", hex, step * 100);

/** How far a Theme is from reading: the sum of what each failing pair lacks. 0 means every pair reads. */
function deficit(t: ThemeTokens): number {
  let sum = 0;
  for (const [fg, bg, need] of contentPairs(t)) {
    const a = colourAt(t, fg), b = colourAt(t, bg);
    if (a && b && HEX6.test(a) && HEX6.test(b)) sum += Math.max(0, need - contrastRatio(a, b));
  }
  return sum;
}

/** Every colour key of a Theme that can move. */
const movable = (t: ThemeTokens): string[] => [...Object.keys(SINGLE), ...t.data.map((_, i) => `data.${i}`)];

/** The two colours that, moved together in steps of 10 %, lower what is missing the most; null when no pair helps. */
function bestPair(t: ThemeTokens, pinned: ReadonlySet<string>, allowPinned: boolean, now: number): [string, string][] | null {
  const keys = movable(t).filter((k) => (allowPinned || !pinned.has(k)) && HEX6.test(colourAt(t, k) ?? ""));
  const options = (key: string) => (["light", "dark"] as const).flatMap((dir) => Array.from({ length: 10 }, (_, i) => shade(colourAt(t, key)!, dir, (i + 1) * 0.1).toUpperCase()));
  let best: { moves: [string, string][]; d: number } | null = null;
  for (let a = 0; a < keys.length; a++) {
    for (let b = a + 1; b < keys.length; b++) {
      const oa = options(keys[a]), ob = options(keys[b]);
      for (const va of oa) {
        const ta = withColour(t, keys[a], va);
        for (const vb of ob) {
          const d = deficit(withColour(ta, keys[b], vb));
          if (d < now - 1e-9 && (!best || d < best.d - 1e-9)) best = { moves: [[keys[a], va], [keys[b], vb]], d };
        }
      }
    }
  }
  return best?.moves ?? null;
}

/** Moves colours until the notes are gone, one small step at a time: each round takes the single colour and shade (lighter or
 * darker, in steps of 2 %) that lowers what is missing the most, so a card turned dark brings the text and the ground behind
 * it along. With `allowPinned` false a colour set by hand never moves; true is "Fix it for me", which moves a colour the
 * person set only when no other can help. Returns the Theme and the labels of the colours that moved, or null when it
 * cannot be made to read. */
function settle(t: ThemeTokens, pinned: ReadonlySet<string>, allowPinned: boolean): { tokens: ThemeTokens; moved: string[] } | null {
  let cur = t;
  const moved = new Set<string>();
  for (let round = 0; round < 40 && deficit(cur) > 0; round++) {
    const now = deficit(cur);
    let best = null as { key: string; value: string; d: number; i: number } | null;
    for (const pool of allowPinned ? [false, true] : [false]) {
      for (const key of movable(cur)) {
        if (pinned.has(key) !== pool) continue;
        const from = colourAt(cur, key);
        if (!from || !HEX6.test(from)) continue;
        for (const dir of ["light", "dark"] as const) {
          for (let i = 1; i <= 50; i++) {
            const value = shade(from, dir, i * 0.02).toUpperCase();
            const d = deficit(withColour(cur, key, value));
            if (d < now - 1e-9 && (!best || d < best.d - 1e-9 || (Math.abs(d - best.d) < 1e-9 && i < best.i))) best = { key, value, d, i };
          }
        }
      }
      if (best) break;
    }
    if (!best) {
      // Stuck between two colours that pull against each other (text between a pale ground and a dark card): move two together, in coarse steps.
      const pair = bestPair(cur, pinned, allowPinned, now);
      if (!pair) break;
      for (const [key, value] of pair) { cur = withColour(cur, key, value); moved.add(key); }
      continue;
    }
    cur = withColour(cur, best.key, best.value);
    moved.add(best.key);
  }
  const result = { tokens: cur, moved: [...moved].map(contentLabel) };
  return allowPinned && deficit(cur) > 0 ? null : result;
}

/** "Fix it for me": the smallest changes that make every pair read, or null when none do. */
export function fixContent(t: ThemeTokens, pinned: ReadonlySet<string> = new Set()): ThemeTokens | null {
  return settle(t, pinned, true)?.tokens ?? null;
}

/** "Keep matching colours in step": after a colour was set by hand, the colours that are not pinned move just enough to keep reading. */
export function keepContentInStep(t: ThemeTokens, pinned: ReadonlySet<string>): { tokens: ThemeTokens; moved: string[] } {
  return settle(t, pinned, false) ?? { tokens: t, moved: [] };
}
