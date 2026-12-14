// Reads a Showcase File's text as JSON and remembers on which line each part sits (GLOSSARY: Showcase File), so a
// mistake can say "line 12" as well as `workspaces[2].metrics[0].shape` (spec 0098 A4). Strict JSON, except that `//` line and `/* */` block comments are
// ignored (a comment inside a text stays text); no trailing commas.

/** A parsed file: the value, and the line (from 1) of each path such as `workspaces[0].name`. */
export type JsonText = { ok: true; value: unknown; lines: Map<string, number> } | { ok: false; message: string; line: number };

/** Parses JSON text and records the line of every key and array element. */
export function readJsonText(text: string): JsonText {
  let i = 0;
  const lines = new Map<string, number>();
  // Offsets of the line breaks, found once: a line is then a binary search, however many values the file holds.
  const breaks: number[] = [];
  for (let k = text.indexOf("\n"); k >= 0; k = text.indexOf("\n", k + 1)) breaks.push(k);
  const lineAt = (pos: number) => {
    let lo = 0, hi = breaks.length; // the number of line breaks before pos
    while (lo < hi) { const mid = (lo + hi) >> 1; if (breaks[mid] < pos) lo = mid + 1; else hi = mid; }
    return lo + 1;
  };
  class Fail extends Error { constructor(m: string, public at: number) { super(m); } }
  // Blanks and comments (`//` to the line end, `/* */`) are skipped in place, so every position, and so every line number, stays true.
  const ws = () => {
    for (;;) {
      while (i < text.length && " \t\r\n".includes(text[i])) i++;
      if (text[i] === "/" && text[i + 1] === "/") { while (i < text.length && text[i] !== "\n") i++; continue; }
      if (text[i] === "/" && text[i + 1] === "*") {
        const end = text.indexOf("*/", i + 2);
        if (end < 0) throw new Fail("a comment is not closed", i);
        i = end + 2; continue;
      }
      return;
    }
  };
  const str = (): string => {
    const start = i;
    i++;
    while (i < text.length && text[i] !== '"') { if (text[i] === "\\") i++; if (text[i] === "\n") throw new Fail("a text is not closed on its line", start); i++; }
    if (i >= text.length) throw new Fail("a text is not closed", start);
    i++;
    try { return JSON.parse(text.slice(start, i)) as string; } catch { throw new Fail("a text holds an escape that JSON does not know", start); }
  };
  const value = (path: string, depth: number): unknown => {
    if (depth > 40) throw new Fail("nested too deeply", i);
    ws();
    lines.set(path, lineAt(i));
    const c = text[i];
    if (c === "{") {
      i++; const o: Record<string, unknown> = {}; ws();
      if (text[i] === "}") { i++; return o; }
      for (;;) {
        ws();
        if (text[i] !== '"') throw new Fail("expected a key in double quotes", i);
        const k = str(); ws();
        if (text[i] !== ":") throw new Fail("expected a colon after the key", i);
        i++;
        if (k === "__proto__") throw new Fail("the key __proto__ is not allowed", i);
        o[k] = value(path ? `${path}.${k}` : k, depth + 1); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "}") { i++; return o; }
        throw new Fail("expected a comma or a closing brace", i);
      }
    }
    if (c === "[") {
      i++; const a: unknown[] = []; ws();
      if (text[i] === "]") { i++; return a; }
      for (;;) {
        a.push(value(`${path}[${a.length}]`, depth + 1)); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "]") { i++; return a; }
        throw new Fail("expected a comma or a closing bracket", i);
      }
    }
    if (c === '"') return str();
    const m = /^(-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i, i + 40));
    if (!m) throw new Fail(i >= text.length ? "the file ends too early" : "expected a value", i);
    i += m[0].length;
    return JSON.parse(m[0]) as unknown;
  };
  try {
    const v = value("", 0); ws();
    if (i < text.length) throw new Fail("there is more after the end of the value", i);
    return { ok: true, value: v, lines };
  } catch (e) {
    if (e instanceof Fail) return { ok: false, message: e.message, line: lineAt(e.at) };
    throw e;
  }
}

/** The line of a path, or of its nearest parent that has one. */
export function lineOfPath(lines: Map<string, number>, path: string): number | undefined {
  let p = path;
  for (;;) {
    const l = lines.get(p);
    if (l) return l;
    const cut = Math.max(p.lastIndexOf("."), p.lastIndexOf("["));
    if (cut <= 0) return lines.get("");
    p = p.slice(0, cut);
  }
}
