// Regression test of the App Look editor's colour logic against real-world palettes (GLOSSARY: App Look; spec 0121): blunt and
// subtle designs, light and dark, and some deliberately broken. Each runs the editor's path: typed as is, then matching colours
// kept in step as each colour is entered (pinned ones stay), then "Make readable". Prints one table.
import { describe, expect, it } from "vitest";
import { APP_LOOK_COLOURS, resolveAppLook, validateAppLook, type AppLook } from "@ziffr/core/app-look";
import { checkDraft, contrastNotes, fixLook, groupCauses, keepInStep, type LookFields } from "./app-look-draft";
import { PALETTES, toFields, type Palette } from "./app-look-palettes.test-data";

// OKLab distance times 100 (about the size of a "just noticeable" step at 2): the perceptual measure of how far a colour moved.
function oklab(hex: string): [number, number, number] {
  const lin = (i: number) => { const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = [lin(0), lin(1), lin(2)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const deltaE = (a: string, b: string) => { const x = oklab(a), y = oklab(b); return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };

/** The most a colour may move in one fix before it counts as "changed the look too much" (OKLab x 100; a full move from mid grey to white is about 40). */
const TOO_MUCH = 25;
/** The hard bound: the nudges go toward white or black and stop at the pure colour, so nothing can move further than this. */
const HARD_BOUND = 100;

type Outcome = "passes" | "linked" | "fixed" | "unfixable";
type Row = { name: string; style: string; outcome: Outcome; moved: number; typedMoved: number; maxShift: number; worst: string; note: string };

const inputOf = (f: LookFields) => ({ light: f.light, dark: f.dark });
const lookOf = (f: LookFields): AppLook => ({ light: { ...f.light }, dark: { ...f.dark } });

/** Every colour variable, both Appearances, resolved (Ziffr's own where the look sets nothing). */
function shiftBetween(before: LookFields, after: LookFields) {
  const a = resolveAppLook(lookOf(before)), b = resolveAppLook(lookOf(after));
  let max = 0, worst = "";
  const changed = new Set<string>();
  for (const mode of ["light", "dark"] as const) for (const n of APP_LOOK_COLOURS) {
    const x = a[mode][n], y = b[mode][n];
    if (x === y) continue;
    changed.add(`${mode}:${n}`);
    const d = deltaE(x, y);
    if (d > max) { max = d; worst = `${n.replace("--color-", "")}${mode === "dark" ? " (dark)" : ""}`; }
  }
  return { max, worst, changed: changed.size };
}

/** What a person does: types each colour in turn (pinning it) with matching colours kept in step, as the editor does. */
function enterOneByOne(typed: LookFields): { fields: LookFields; pinned: Set<string> } {
  let f: LookFields = { light: {}, dark: {} };
  const pinned = new Set<string>();
  for (const mode of ["light", "dark"] as const) for (const [name, value] of Object.entries(typed[mode])) {
    const next: LookFields = { light: { ...f.light }, dark: { ...f.dark } };
    next[mode][name] = value;
    pinned.add(`${mode}:${name}`);
    const r = keepInStep(inputOf(next), pinned);
    f = { light: { ...next.light, ...r.fields.light }, dark: { ...next.dark, ...r.fields.dark } };
    // The editor merges what moved over what was typed; a pinned colour is always the typed one.
    for (const k of pinned) { const [m, n] = k.split(":") as ["light" | "dark", string]; f[m][n] = typed[m][n]; }
  }
  return { fields: f, pinned };
}

function run(p: Palette): Row {
  const typed: LookFields = { light: toFields(p.light), dark: toFields(p.dark) };
  const t0 = Date.now();
  const row: Row = { name: p.name, style: p.style, outcome: "passes", moved: 0, typedMoved: 0, maxShift: 0, worst: "", note: "" };
  if (checkDraft(inputOf(typed)).ok) return row;
  // 1. Matching colours in step, as each colour is entered.
  const { fields: linked, pinned } = enterOneByOne(typed);
  for (const k of pinned) { const [m, n] = k.split(":") as ["light" | "dark", string]; expect(linked[m][n], `${p.name}: pinned ${k} moved`).toBe(typed[m][n]); }
  if (checkDraft(inputOf(linked)).ok) {
    const s = shiftBetween(typed, linked);
    expect(validateAppLook(lookOf(linked)).ok).toBe(true);
    return { ...row, outcome: "linked", moved: s.changed, maxShift: s.max, worst: s.worst };
  }
  // 2. "Make readable" on what is there (pins are cleared by the editor for the causes it fixes).
  const fixed = fixLook(inputOf(linked), pinned);
  expect(Date.now() - t0, `${p.name} took too long`).toBeLessThan(15000);
  if (fixed) {
    expect(validateAppLook(lookOf(fixed)).ok, `${p.name}: fixed look must pass the validator`).toBe(true);
    const s = shiftBetween(typed, fixed);
    const typedMoved = (["light", "dark"] as const).reduce((n, m) => n + Object.keys(typed[m]).filter((k) => fixed[m][k] !== typed[m][k]).length, 0);
    return { ...row, outcome: "fixed", moved: s.changed, typedMoved, maxShift: s.max, worst: s.worst };
  }
  // 3. Unfixable: the calm message, not a wrong result. Nothing was changed; every cause has one plain sentence without ratios.
  const c = checkDraft(inputOf(linked));
  expect(c.ok).toBe(false);
  const look = !c.ok ? c.look : null;
  const causes = look ? groupCauses(contrastNotes(look), look, pinned) : [];
  expect(causes.length, `${p.name}: unfixable but no cause named`).toBeGreaterThan(0);
  for (const cause of causes) { expect(cause.sentence).not.toMatch(/\d+(\.\d)? to \d/); expect(cause.sentence.length).toBeGreaterThan(10); }
  return { ...row, outcome: "unfixable", note: causes[0].sentence.slice(0, 70) };
}

describe("App Look colour logic on real-world palettes", () => {
  const rows: Row[] = [];
  for (const p of PALETTES) {
    // A palette the search cannot fix tries every step before it refuses: about 2 s here, 30 s on a loaded CI runner, so the default 5 s is too tight.
    it(`${p.name} ends passing, unchanged where pinned, or with a calm refusal`, () => { rows.push(run(p)); }, 60_000);
  }
  it("moves no colour further than the documented bound, and prints the table", () => {
    const lines = rows.map((r) => `${r.name.padEnd(30)} ${r.style.padEnd(10)} ${r.outcome.padEnd(9)} moved ${String(r.moved).padStart(2)} (typed ${r.typedMoved}) max ${r.maxShift.toFixed(1).padStart(5)} ${r.worst}${r.note ? "  | " + r.note : ""}`);
    const count = (o: Outcome) => rows.filter((r) => r.outcome === o).length;
    process.stdout.write(`\n${lines.join("\n")}\n\nTotal ${rows.length}: passes as typed ${count("passes")}, linked ${count("linked")}, fixed ${count("fixed")}, unfixable ${count("unfixable")}. Too much (> ${TOO_MUCH}): ${rows.filter((r) => r.maxShift > TOO_MUCH).map((r) => r.name).join(", ") || "none"}\n`);
    expect(rows.length).toBe(PALETTES.length);
    for (const r of rows) expect(r.maxShift, `${r.name}: ${r.worst}`).toBeLessThanOrEqual(HARD_BOUND);
  });
});
