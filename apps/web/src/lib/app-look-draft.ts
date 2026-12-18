// The pure parts of the live App Look editor (GLOSSARY: App Look; spec 0121, ticket #3239): the variables grouped by what
// they do with plain labels, the draft turned into the custom properties to put on the page, the plain contrast notes shown
// beside a swatch, and the lookup from a clicked element's colour to the variable that draws it. Nothing here reads the
// DOM except `applyToStyle`, which takes the style object it writes to. The draft only ever reaches the page through the
// core's `appLookVars` (validated forms only), never as raw text. It dresses Ziffr's own screens: the deck, slide and
// PowerPoint code never reads it.
import { contrastRatio, mixHex } from "@ziffr/pack/theme-dark";
import { APP_LOOK_NAMES, CONTRAST_PAIRS, DEFAULT_APP_LOOK, appLookVars, parseColour, parseRadius, parseShadow, resolveAppLook, runtimeName, validateAppLook, type AppLook } from "@ziffr/core/app-look";
import { fontOf } from "@ziffr/core/themes";
import type { FontId } from "@ziffr/core/types";

/** What one variable is edited as. */
type VariableKind = "colour" | "font" | "radius" | "shadow";
/** One variable with the plain words for it. */
export type LookVariable = { name: string; label: string; kind: VariableKind };
/** A group of variables that do one kind of job. */
export type LookGroup = { id: string; label: string; hint: string; variables: LookVariable[] };

const c = (n: string, label: string): LookVariable => ({ name: `--color-${n}`, label, kind: "colour" });

/** Every variable of an App Look, grouped by what it does, in the order the editor shows them. */
export const LOOK_GROUPS: readonly LookGroup[] = [
  { id: "brand", label: "Brand", hint: "Buttons and the colour that marks what you can act on.", variables: [c("primary", "Buttons"), c("primary-foreground", "Text on buttons"), c("ring", "Focus outline"), c("destructive", "Delete buttons"), c("destructive-foreground", "Text on delete buttons")] },
  { id: "backgrounds", label: "Backgrounds", hint: "The page and the surfaces on it.", variables: [c("background", "Page"), c("card", "Cards"), c("popover", "Menus and panels"), c("secondary", "Quiet buttons"), c("muted", "Quiet areas"), c("accent", "Hover and selected"), c("target-band", "Target band")] },
  { id: "text", label: "Text", hint: "Writing on those surfaces.", variables: [c("foreground", "Text on the page"), c("card-foreground", "Text on cards"), c("popover-foreground", "Text in menus"), c("secondary-foreground", "Text on quiet buttons"), c("muted-foreground", "Fainter text"), c("accent-foreground", "Text on hover and selected")] },
  { id: "borders", label: "Borders", hint: "Lines and field edges.", variables: [c("border", "Lines"), c("input", "Field edges")] },
  { id: "status", label: "Status", hint: "Good, bad and warning values.", variables: [c("good", "Good"), c("good-ground", "Good, background"), c("bad", "Bad"), c("bad-ground", "Bad, background"), c("warn", "Warning"), c("warn-ground", "Warning, background")] },
  { id: "sidebar", label: "Sidebar", hint: "The menu at the side.", variables: [c("sidebar", "Sidebar"), c("sidebar-foreground", "Text in the sidebar"), c("sidebar-primary", "Marked item"), c("sidebar-primary-foreground", "Text on the marked item"), c("sidebar-accent", "Hovered item"), c("sidebar-accent-foreground", "Text on the hovered item"), c("sidebar-border", "Sidebar lines"), c("sidebar-ring", "Sidebar focus outline")] },
  { id: "charts", label: "Charts", hint: "The colours of lines and bars, in order.", variables: [1, 2, 3, 4, 5].map((i) => c(`chart-${i}`, `Chart colour ${i}`)) },
  { id: "fonts", label: "Fonts", hint: "Ziffr's own list of fonts.", variables: [{ name: "--font-sans", label: "Text", kind: "font" }, { name: "--font-heading", label: "Headings", kind: "font" }] },
  { id: "corners", label: "Corners", hint: "How round things are, 0 to 32 px.", variables: [{ name: "--radius", label: "Corners", kind: "radius" }, { name: "--radius-card", label: "Card corners", kind: "radius" }, { name: "--radius-control", label: "Control corners", kind: "radius" }] },
  { id: "shadow", label: "Shadow", hint: "The shadow under cards.", variables: [{ name: "--shadow-card", label: "Card shadow", kind: "shadow" }] },
];

/** The plain label of a variable ("Cards"), or its name when it is not listed. */
export function labelOf(name: string): string {
  for (const g of LOOK_GROUPS) { const v = g.variables.find((x) => x.name === name); if (v) return v.label; }
  return name;
}

/** The group a variable sits in, or null. */
export const groupOf = (name: string): LookGroup | null => LOOK_GROUPS.find((g) => g.variables.some((v) => v.name === name)) ?? null;

// ---------------------------------------------------------------------------------------------------------------------
// The draft on the page.

/** The custom properties and font stylesheets the page wears for a draft: Ziffr's own colours for everything the draft
 * leaves out (so a variable the saved look set and the draft cleared falls back at once), then the draft's. Only
 * `appLookVars` writes values, so nothing but checked forms gets through. `draft` must have passed `validateAppLook`. */
export function draftVars(draft: AppLook): { vars: Record<string, string>; fonts: string[] } {
  const base = appLookVars({ light: DEFAULT_APP_LOOK.light, dark: DEFAULT_APP_LOOK.dark }).vars;
  const own = appLookVars(draft);
  return { vars: { ...base, ...own.vars }, fonts: own.fonts };
}

/** The runtime property names an App Look may set (what to snapshot and restore). */
export const LOOK_PROPERTIES: readonly string[] = [...new Set(APP_LOOK_NAMES.map(runtimeName))];

/** The part of a CSS style object the editor writes to. */
export type StyleLike = { getPropertyValue(name: string): string; setProperty(name: string, value: string): void; removeProperty(name: string): string };

/** Puts the draft's properties on a style, drops the look properties it does not set (a saved font the draft cleared), and
 * returns a function that puts every look property back as it was before: closing the editor restores the saved look at once. */
export function applyToStyle(style: StyleLike, vars: Record<string, string>): () => void {
  const before = LOOK_PROPERTIES.map((p) => [p, style.getPropertyValue(p)] as const);
  for (const p of LOOK_PROPERTIES) if (!(p in vars)) style.removeProperty(p);
  for (const [p, v] of Object.entries(vars)) if (LOOK_PROPERTIES.includes(p)) style.setProperty(p, v);
  return () => { for (const [p, v] of before) { if (v === "") style.removeProperty(p); else style.setProperty(p, v); } };
}

// ---------------------------------------------------------------------------------------------------------------------
// Contrast beside the swatch.

/** A pair that reads badly: which variables, in which Appearance, and the sentence for the person. */
export type ContrastNote = { names: [string, string]; mode: "light" | "dark"; sentence: string; need: number };

const ratioText = (r: number) => (Math.floor(r * 10) / 10).toFixed(1);

/** The pairs of a look that fail, from the same pairs and needs the validator uses, in plain words, such as "Text on cards is
 * too faint in dark, 2.1 to 1, needs 4.5". The look is the cleaned draft; an input that does not pass form checks has none. */
export function contrastNotes(draft: AppLook): ContrastNote[] {
  const r = resolveAppLook(draft);
  const out: ContrastNote[] = [];
  for (const mode of ["light", "dark"] as const) {
    for (const [fg, bg, need] of CONTRAST_PAIRS) {
      const a = r[mode][fg], b = r[mode][bg];
      if (!a || !b) continue;
      const ratio = contrastRatio(a, b);
      if (ratio >= need) continue;
      const kind = need >= 4.5 ? "is too faint" : "does not stand out enough";
      // Both ends are named by their labels (the label of a text colour already says "Text on ...").
      out.push({ names: [fg, bg], mode, need, sentence: `"${labelOf(fg)}" ${kind} against "${labelOf(bg)}" in ${mode} (${ratioText(ratio)} to 1, needs ${need}).` });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// One cause, one calm line; undoing, fixing and keeping matching colours in step. All pure, and the core's validator stays
// the authority: nothing here is trusted by the page, every result still goes through `checkDraft`.

/** The typed values of an App Look, as the editor holds them. */
export type LookFields = { light: Record<string, string>; dark: Record<string, string> };
/** The colour a person changed that several contrast refusals come from, with one calm sentence and the technical ones. */
export type ContrastCause = { name: string; mode: "light" | "dark"; sentence: string; details: string[] };

const HEX6 = /^#[0-9A-F]{6}$/i;
/** The colour moved toward white or black by `step` (0 to 1): plain hex. */
const shade = (hex: string, dir: "light" | "dark", step: number) => mixHex(dir === "light" ? "#FFFFFF" : "#000000", hex, step * 100);

/** The nearest colour, lighter or darker, for which `ok` holds, moving in steps of 2 %; null when none does. */
function nearest(from: string, ok: (c: string) => boolean): { value: string; dir: "light" | "dark"; i: number } | null {
  let best: { value: string; dir: "light" | "dark"; i: number } | null = null;
  for (const dir of ["light", "dark"] as const) {
    for (let i = 1; i <= 50; i++) { const c = shade(from, dir, i * 0.02); if (ok(c)) { if (!best || i < best.i) best = { value: c, dir, i }; break; } }
  }
  return best;
}

const withValue = (look: AppLook, mode: "light" | "dark", name: string, value: string): AppLook => ({ light: { ...look.light }, dark: { ...look.dark }, [mode]: { ...look[mode], [name]: value } });

/** The smallest change to one colour that makes every pair it is in pass in its Appearance, or null when none does. */
function cureFor(look: AppLook, name: string, mode: "light" | "dark"): { value: string; dir: "light" | "dark"; i: number } | null {
  const cur = resolveAppLook(look)[mode][name];
  if (!cur || !HEX6.test(cur)) return null;
  // A dark colour that is worked out from its light one follows it, so changing the light one must clear both Appearances.
  const both = mode === "light" && !(name in look.dark);
  return nearest(cur, (c) => !contrastNotes(withValue(look, mode, name, c)).some((n) => (n.mode === mode || both) && n.names.includes(name)));
}

/** The failing notes grouped by the colour that caused them: the colour the person set (preferring one they typed, then the one
 * most pairs fail on, then the ground). `typed` holds `light:--color-card`-style keys. Each cause has one calm sentence with no
 * ratios, and the technical sentences as `details`. */
export function groupCauses(notes: readonly ContrastNote[], look: AppLook, typed: ReadonlySet<string> = new Set()): ContrastCause[] {
  const count = new Map<string, number>();
  for (const n of notes) for (const x of n.names) count.set(`${n.mode}:${x}`, (count.get(`${n.mode}:${x}`) ?? 0) + 1);
  // A dark colour the person did not set is worked out from the light one: its refusals belong to the light colour.
  const owner = (mode: "light" | "dark", name: string): "light" | "dark" => (mode === "dark" && !(name in look.dark) && name in look.light ? "light" : mode);
  const rank = (mode: "light" | "dark", name: string) => (typed.has(`${mode}:${name}`) ? 1000 : 0) + (name in look[mode] ? 100 : 0) + (count.get(`${mode}:${name}`) ?? 0);
  const causes = new Map<string, { name: string; mode: "light" | "dark"; notes: ContrastNote[] }>();
  for (const n of notes) {
    const [fg, bg] = n.names;
    const name = rank(n.mode, fg) > rank(n.mode, bg) ? fg : bg;
    const mode = owner(n.mode, name);
    const key = `${mode}:${name}`;
    const c = causes.get(key) ?? { name, mode, notes: [] };
    c.notes.push(n); causes.set(key, c);
  }
  return [...causes.values()].map((c) => {
    const label = `${labelOf(c.name)} (${c.mode})`;
    const others = [...new Set(c.notes.map((n) => labelOf(n.names[0] === c.name ? n.names[1] : n.names[0])))].slice(0, 2).join(" and ");
    const cure = cureFor(look, c.name, c.mode);
    const isGround = c.notes.some((n) => n.names[1] === c.name);
    const tail = isGround ? (c.notes.some((n) => n.need >= 4.5) ? "text on it would be hard to read" : "things drawn on it would be hard to see") : `it would be hard to see against ${others}`;
    const sentence = cure ? `${label} is too ${cure.dir === "light" ? "dark" : "light"}: ${tail}.` : `${label} is too close in tone to ${others}: they would blur together.`;
    return { name: c.name, mode: c.mode, sentence, details: c.notes.map((n) => n.sentence) };
  });
}

/** The colours that sit under things (a surface other colours are drawn on): moving one of these shifts the whole look. */
const GROUNDS = new Set(CONTRAST_PAIRS.map((p) => p[1]));

/** One colour set to a value in an Appearance. */
type Assign = { mode: "light" | "dark"; name: string; value: string };

/** For a colour that is too pale or too dark against its card (a pastel button whose text was already moved dark), the nearest
 * shade for which the text drawn on it, snapped to white or black, passes as well. Moves both; null when no shade does. */
function cureWithText(look: AppLook, name: string, mode: "light" | "dark"): { steps: Assign[]; i: number } | null {
  const texts = [...new Set(CONTRAST_PAIRS.filter((p) => p[1] === name && p[2] >= 4.5).map((p) => p[0]))];
  const cur = resolveAppLook(look)[mode][name];
  if (!texts.length || !cur || !HEX6.test(cur)) return null;
  const both = mode === "light" && !(name in look.dark);
  const set = (c: string): AppLook => texts.reduce((w, t) => withValue(w, mode, t, contrastRatio(c, "#FFFFFF") >= contrastRatio(c, "#000000") ? "#FFFFFF" : "#000000"), withValue(look, mode, name, c));
  const hit = nearest(cur, (c) => { const w = set(c); return !contrastNotes(w).some((n) => (n.mode === mode || both) && (n.names.includes(name) || n.names.some((x) => texts.includes(x)))); });
  if (!hit) return null;
  const w = set(hit.value);
  return { steps: [name, ...texts].map((n) => ({ mode, name: n, value: w[mode][n] })), i: hit.i };
}

/** The colour (or colour with its text) to move for one cause: its own, or the other end of a pair it fails in when its own
 * cannot be cured (a card can be too close to a pale field edge for any card colour to help, while the edge can simply be
 * darkened). Among those that can be cured the smallest move wins, a surface counting double because it carries the look;
 * moving the text along with a colour is the last resort. Null when nothing works. */
function pickCure(work: AppLook, cause: ContrastCause, notes: readonly ContrastNote[]): Assign[] | null {
  const cands = new Map<string, { mode: "light" | "dark"; name: string }>([[`${cause.mode}:${cause.name}`, { mode: cause.mode, name: cause.name }]]);
  for (const n of notes) {
    if (!n.names.includes(cause.name) || (n.mode !== cause.mode && !(n.mode === "dark" && cause.mode === "light"))) continue;
    for (const x of n.names) {
      // A dark colour that is worked out from the light one is moved through the light one.
      const mode = n.mode === "dark" && !(x in work.dark) && x in work.light ? "light" : n.mode;
      cands.set(`${mode}:${x}`, { mode, name: x });
    }
  }
  // The cause's own colour first: one move that clears every pair it is in.
  const own = cureFor(work, cause.name, cause.mode);
  if (own) return [{ mode: cause.mode, name: cause.name, value: own.value }];
  let best: { steps: Assign[]; cost: number } | null = null;
  for (const c of cands.values()) {
    const cure = cureFor(work, c.name, c.mode);
    if (!cure) continue;
    const cost = cure.i * (GROUNDS.has(c.name) ? 2 : 1);
    if (!best || cost < best.cost) best = { steps: [{ ...c, value: cure.value }], cost };
  }
  if (best) return best.steps;
  for (const c of cands.values()) {
    const cure = cureWithText(work, c.name, c.mode);
    if (cure && (!best || cure.i < best.cost)) best = { steps: cure.steps, cost: cure.i };
  }
  return best?.steps ?? null;
}

/** Nudges each cause's colour in small steps, lighter or darker, until its pairs pass; light and dark separately. Where the
 * cause's own colour cannot be cured the other end of its pairs is nudged instead. Returns the fixed fields, or null when
 * some cause has no colour that works (nothing is changed then). */
export function fixLook(fields: LookFields, pinned: ReadonlySet<string> = new Set()): LookFields | null {
  const first = fixFrom(fields);
  if (first || !pinned.size) return first;
  // Colours that followed a typed one (kept in step) may have been moved into a corner no single nudge leaves (a status
  // ground pushed dark because its pale text was typed): start again from the colours set by hand only.
  const hand: LookFields = { light: {}, dark: {} };
  for (const mode of ["light", "dark"] as const) for (const [n, v] of Object.entries(fields[mode])) if (pinned.has(`${mode}:${n}`)) hand[mode][n] = v;
  return fixFrom(hand);
}

function fixFrom(fields: LookFields): LookFields | null {
  const { look, reasons } = cleanForm(fields);
  if (reasons.length) return null;
  let work = look;
  for (let round = 0; round < 80; round++) {
    const notes = contrastNotes(work);
    const causes = groupCauses(notes, work);
    if (!causes.length) return { light: { ...work.light }, dark: { ...work.dark } };
    const steps = pickCure(work, causes[0], notes);
    if (!steps) return null;
    for (const st of steps) work = withValue(work, st.mode, st.name, st.value);
  }
  return null;
}

/** Keeps matching colours in step: for each pair that fails, moves the colour drawn on the surface (or, when the person typed
 * that one, the surface) just far enough for the pair to pass. Colours in `typed` (`light:--color-card`) are never moved. Only
 * colours that would otherwise fail move. Returns the fields and the plain names of what moved, such as "Text on cards". */
export function keepInStep(fields: LookFields, typed: ReadonlySet<string>): { fields: LookFields; moved: string[] } {
  const { look, reasons } = cleanForm(fields);
  if (reasons.length) return { fields, moved: [] };
  let work = look;
  const moved = new Set<string>();
  const stuck = new Set<string>();
  for (let round = 0; round < 80; round++) {
    // The colour drawn on a surface moves; the surface moves only when the person typed the colour drawn on it. A colour moves
    // until all its pairs pass, and one that no shade helps is left for the calm message.
    let step: { mode: "light" | "dark"; name: string; value: string } | null = null;
    for (const n of contrastNotes(work)) {
      const [fg, bg] = n.names;
      const name = !typed.has(`${n.mode}:${fg}`) ? fg : !typed.has(`${n.mode}:${bg}`) ? bg : null;
      if (!name || stuck.has(`${n.mode}:${name}`)) continue;
      const cure = cureFor(work, name, n.mode);
      if (cure) { step = { mode: n.mode, name, value: cure.value }; break; }
      stuck.add(`${n.mode}:${name}`);
    }
    if (!step) break;
    work = withValue(work, step.mode, step.name, step.value);
    moved.add(`${step.mode}:${step.name}`);
  }
  const out: LookFields = { light: { ...fields.light }, dark: { ...fields.dark } };
  for (const key of moved) { const [mode, name] = key.split(":") as ["light" | "dark", string]; out[mode][name] = work[mode][name]; }
  return { fields: out, moved: [...moved].map((k) => { const [mode, name] = k.split(":"); return mode === "dark" ? `${labelOf(name)} (dark)` : labelOf(name); }) };
}

/** The notes that mention a variable, for the swatch of that variable. */
export const notesFor = (notes: readonly ContrastNote[], name: string): ContrastNote[] => notes.filter((n) => n.names.includes(name));

/** What the editor knows about a typed draft: the look to wear, or what is wrong with it. `notes` are the plain contrast
 * sentences (a look can have them and still be refused); `reasons` are form refusals such as "not a colour", as text only. */
export type Checked = { ok: true; look: AppLook; notes: [] } | { ok: false; look: AppLook | null; reasons: string[]; notes: ContrastNote[] };

const COLOUR_NAMES = new Set(APP_LOOK_NAMES.filter((n) => n.startsWith("--color-")));

/** The typed values read one by one into their canonical form; a value that is not of its kind gives a plain reason. */
function cleanForm(input: { light: Record<string, string>; dark: Record<string, string> }): { look: AppLook; reasons: string[] } {
  const look: AppLook = { light: {}, dark: {} };
  const reasons: string[] = [];
  for (const mode of ["light", "dark"] as const) {
    for (const [name, value] of Object.entries(input[mode])) {
      const v = COLOUR_NAMES.has(name) ? parseColour(value) : name.startsWith("--radius") ? parseRadius(value) : name === "--shadow-card" ? parseShadow(value) : fontOf(value as FontId) ? value : null;
      if (v === null) reasons.push(`${labelOf(name)}${mode === "dark" ? " (dark)" : ""}: ${KIND_HELP[kindOf(name)]}`);
      else look[mode][name] = v;
    }
  }
  return { look, reasons };
}
const kindOf = (name: string): VariableKind => LOOK_GROUPS.flatMap((g) => g.variables).find((v) => v.name === name)?.kind ?? "colour";
const KIND_HELP: Record<VariableKind, string> = {
  colour: "write a colour as a hex value such as the ones shown, or as rgb or oklch",
  font: "choose one of Ziffr's fonts",
  radius: "a corner is a number of px from 0 to 32, such as 8px",
  shadow: "a shadow is x, y, blur and a hex colour, as in the example shown",
};

/** The same validator the server runs on the typed values, plus plain contrast sentences when only contrast fails. */
export function checkDraft(input: { light: Record<string, string>; dark: Record<string, string> }): Checked {
  const { look, reasons } = cleanForm(input);
  if (reasons.length) return { ok: false, look: null, reasons, notes: [] };
  const v = validateAppLook(look);
  return v.ok ? { ok: true, look: v.look, notes: [] } : { ok: false, look, reasons: [], notes: contrastNotes(look) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Pick mode: from a clicked element to the colour it uses.

/** A colour as red, green, blue and alpha (0 to 1), or null. Reads the forms a browser reports: rgb(), rgba() and color(srgb). */
export function parseCssColour(s: string): [number, number, number, number] | null {
  const m = /^(?:rgba?|color)\(\s*(?:srgb\s+)?([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(s.trim());
  if (!m) return null;
  const srgb = /^color\(/i.test(s.trim());
  const ch = [m[1], m[2], m[3]].map((x) => Math.round(srgb ? Number(x) * 255 : Number(x)));
  const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  return ch.some((x) => Number.isNaN(x)) || Number.isNaN(a) ? null : [ch[0], ch[1], ch[2], a];
}

/** What a clicked colour is: the text, the background or the border of the element. */
export type PickRole = "text" | "background" | "border";

const BACKGROUNDS = ["background", "card", "popover", "primary", "secondary", "muted", "accent", "destructive", "sidebar", "sidebar-accent", "sidebar-primary", "good-ground", "bad-ground", "warn-ground", "target-band", "chart-1", "chart-2", "chart-3", "chart-4", "chart-5"];
const TEXTS = ["foreground", "card-foreground", "popover-foreground", "muted-foreground", "primary-foreground", "secondary-foreground", "accent-foreground", "destructive-foreground", "sidebar-foreground", "sidebar-primary-foreground", "sidebar-accent-foreground", "good", "bad", "primary", "destructive", "sidebar-primary", "chart-1", "chart-2", "chart-3", "chart-4", "chart-5"];
const BORDERS = ["border", "input", "ring", "sidebar-border", "sidebar-ring", "good", "bad", "primary"];
/** The text colour that belongs on each ground, tried first when the ground is known (several variables share one colour). */
const TEXT_FOR_GROUND: Record<string, string> = { background: "foreground", card: "card-foreground", popover: "popover-foreground", primary: "primary-foreground", secondary: "secondary-foreground", muted: "muted-foreground", accent: "accent-foreground", destructive: "destructive-foreground", sidebar: "sidebar-foreground", "sidebar-primary": "sidebar-primary-foreground", "sidebar-accent": "sidebar-accent-foreground" };

/** The variable (full name, `--color-x`) whose resolved colour equals the target, among those that fit the role, trying the one
 * that belongs on `ground` first; null when none matches. `colours` maps a variable name without the prefix to its resolved colour. */
export function pickVariable(target: [number, number, number, number], role: PickRole, colours: Record<string, [number, number, number, number] | null>, ground?: string | null): string | null {
  const list = role === "background" ? BACKGROUNDS : role === "text" ? TEXTS : BORDERS;
  const first = role === "text" && ground && TEXT_FOR_GROUND[ground] ? [TEXT_FOR_GROUND[ground]] : [];
  for (const n of [...first, ...list]) {
    const col = colours[n];
    if (col && col[0] === target[0] && col[1] === target[1] && col[2] === target[2]) return `--color-${n}`;
  }
  return null;
}

/** The resolved colour of every colour variable on a page: the page is asked to draw each as a probe's colour, since a
 * variable's own value is `light-dark(...)` text. The probe is removed again. */
function resolvedColours(doc: Document): Record<string, [number, number, number, number] | null> {
  const win = doc.defaultView;
  const out: Record<string, [number, number, number, number] | null> = {};
  if (!win) return out;
  const probe = doc.createElement("span");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;left:-9999px;top:0;pointer-events:none;";
  doc.body.appendChild(probe);
  try {
    for (const full of APP_LOOK_NAMES.filter((n) => n.startsWith("--color-"))) {
      const short = full.slice("--color-".length);
      probe.style.color = `var(--${short})`;
      out[short] = parseCssColour(win.getComputedStyle(probe).color);
    }
  } finally { probe.remove(); }
  return out;
}

/** The variable behind a clicked element and how it was told, or null with nothing to say. Text wins where the element
 * holds text of its own; otherwise the nearest ground behind it; otherwise its border. */
export function variableForElement(el: Element): { name: string; role: PickRole } | null {
  const doc = el.ownerDocument, win = doc.defaultView;
  if (!win) return null;
  const colours = resolvedColours(doc);
  const opaque = (cs: CSSStyleDeclaration) => { const p = parseCssColour(cs.backgroundColor); return p && p[3] > 0.5 ? p : null; };
  // The ground behind the element: the nearest ancestor (or itself) with an opaque background that is one of the variables.
  let ground: string | null = null;
  for (let n: Element | null = el; n; n = n.parentElement) {
    const p = opaque(win.getComputedStyle(n));
    if (!p) continue;
    const hit = pickVariable(p, "background", colours);
    if (hit) { ground = hit.slice("--color-".length); break; }
  }
  const own = win.getComputedStyle(el);
  const hasText = [...el.childNodes].some((c) => c.nodeType === 3 && (c.textContent ?? "").trim() !== "");
  if (hasText) {
    const t = parseCssColour(own.color);
    const hit = t && pickVariable(t, "text", colours, ground);
    if (hit) return { name: hit, role: "text" };
  }
  const bg = opaque(own);
  if (bg) { const hit = pickVariable(bg, "background", colours); if (hit) return { name: hit, role: "background" }; }
  const b = parseCssColour(own.borderTopColor);
  if (b && b[3] > 0.5 && parseFloat(own.borderTopWidth) > 0) { const hit = pickVariable(b, "border", colours); if (hit) return { name: hit, role: "border" }; }
  if (ground) return { name: `--color-${ground}`, role: "background" };
  return null;
}

/** Whether the live editor is offered at all: Owners and Admins, never a key and never the demo (the core checks again on save). */
export const mayEditLook = (actor: { role: string; key?: unknown }, demo: boolean): boolean => !demo && !actor.key && (actor.role === "owner" || actor.role === "admin");
