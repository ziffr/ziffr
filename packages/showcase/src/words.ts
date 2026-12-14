// Small word helpers for the messages of `check` (GLOSSARY: Showcase File): "did you mean" and plain lists. Pure.

/** The number of single-letter changes between two words. */
export function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}

/** The longest written word that is compared with the allowed ones. */
const MAX_WORD = 64;

/** The allowed word closest to what was written, when it is close enough to be a slip of the pen; else undefined. */
export function didYouMean(written: unknown, allowed: readonly string[]): string | undefined {
  if (typeof written !== "string" || written === "" || allowed.length === 0) return undefined;
  // A long word is no slip of the pen, and measuring it costs its length times the allowed word's: no suggestion.
  if (written.length > MAX_WORD) return undefined;
  const w = written.toLowerCase();
  let best: string | undefined;
  let bestD = Infinity;
  for (const a of allowed) {
    const d = a.toLowerCase().includes(w) || w.includes(a.toLowerCase()) ? 1 : distance(w, a.toLowerCase());
    if (d < bestD) { best = a; bestD = d; }
  }
  return best !== undefined && bestD <= Math.max(2, Math.floor(w.length / 3)) ? best : undefined;
}

/** Words joined as “a”, “b” or “c”, at most `max` of them. */
export function quoted(words: readonly string[], max = 12): string {
  const shown = words.slice(0, max).map((w) => `“${w}”`);
  const more = words.length > max ? ` and ${words.length - max} more (run showcase vocabulary)` : "";
  if (shown.length <= 1) return shown.join("") + more;
  return `${shown.slice(0, -1).join(", ")} or ${shown[shown.length - 1]}${more}`;
}
