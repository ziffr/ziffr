// The App Look (GLOSSARY: App Look, Appearance, Design Token; spec 0121, ticket #3228): the colours, fonts, corners and
// shadows of Ziffr's own screens, as a set of Tailwind theme variables. It is data, never CSS: a fixed list of allowed
// names, each value read from untrusted input into one plain form (hex colour, known font, bounded px lengths, a
// shadow of at most three layers), nothing else (AGENTS.md rule 4). Colours carry a light and a dark value (shown with
// `light-dark()`); a missing dark value is worked out from the light one with the Theme's own methods (theme-dark) and
// checked. Contrast is checked on the whole result and a pair that fails is REFUSED with its reason, never adjusted:
// Ziffr never draws a colour other than the one chosen (spec 0121, owner decision). The one adjustment: a default dark
// text colour whose ground the look changed (and which the look did not set) is nudged to read on that new ground, and
// the result is then checked like everything else. Only the cleaned variables go to the
// browser (AGENTS.md rule 3). Pure; High contrast ignores an App Look (the caller does not apply it).
import { contrastRatio, readableOn } from "@ziffr/pack/theme-dark";
import { fromHsl, toHsl } from "./theme-dark";
import { onFill } from "./theme-look";
import { fontOf } from "./themes";
import type { FontId } from "./types";

/** An App Look as stored: only the variables it sets, light values and dark values, all cleaned. */
export type AppLook = { light: Record<string, string>; dark: Record<string, string> };

/** A reason an App Look (or one of its values) is refused, for the person who wrote it; `name` is the variable or null. */
export type AppLookRefusal = { name: string | null; reason: string };

/** Every colour variable in full: the default plus the look's own, light and dark. */
export type ResolvedLook = { light: Record<string, string>; dark: Record<string, string> };

/** The colour variables an App Look may set (Tailwind's `--color-*` names, shadcn/ui's plus Ziffr's good, bad, warn and band). */
export const APP_LOOK_COLOURS = [
  "background", "foreground", "card", "card-foreground", "popover", "popover-foreground", "primary", "primary-foreground",
  "secondary", "secondary-foreground", "muted", "muted-foreground", "accent", "accent-foreground", "destructive",
  "destructive-foreground", "border", "input", "ring", "chart-1", "chart-2", "chart-3", "chart-4", "chart-5",
  "sidebar", "sidebar-foreground", "sidebar-primary", "sidebar-primary-foreground", "sidebar-accent",
  "sidebar-accent-foreground", "sidebar-border", "sidebar-ring", "good", "good-ground", "bad", "bad-ground", "warn", "warn-ground", "target-band",
].map((n) => `--color-${n}`);
/** The font variables: each takes the id of a font from Ziffr's fixed list (the Font Sets draw on the same fonts). */
export const APP_LOOK_FONTS = ["--font-sans", "--font-heading"] as const;
/** The corner variables Ziffr's frame uses: the base, cards and controls (`--radius-sm` and up derive from the base). */
export const APP_LOOK_RADII = ["--radius", "--radius-card", "--radius-control"] as const;
/** The shadow variables (one so far). A shadow has no dark value of its own. */
export const APP_LOOK_SHADOWS = ["--shadow-card"] as const;
/** Every variable name an App Look may set. */
export const APP_LOOK_NAMES: readonly string[] = [...APP_LOOK_COLOURS, ...APP_LOOK_FONTS, ...APP_LOOK_RADII, ...APP_LOOK_SHADOWS];

const COLOUR_SET = new Set(APP_LOOK_COLOURS);
const MAX_VALUE_LENGTH = 200;
const MAX_ENTRIES = 80;

/** Ziffr's own look, equal to `packages/design-tokens` (a test compares them): what an App Look that sets nothing wears. */
export const DEFAULT_APP_LOOK: ResolvedLook = {
  light: {
    "--color-background": "#F4F3EF", "--color-foreground": "#1C1B18", "--color-card": "#FFFFFF", "--color-card-foreground": "#1C1B18",
    "--color-popover": "#FFFFFF", "--color-popover-foreground": "#1C1B18", "--color-primary": "#1C1B18", "--color-primary-foreground": "#F4F3EF",
    "--color-secondary": "#ECEAE4", "--color-secondary-foreground": "#1C1B18", "--color-muted": "#EEECE6", "--color-muted-foreground": "#625F55",
    "--color-accent": "#E9E7E0", "--color-accent-foreground": "#1C1B18", "--color-destructive": "#B3261E", "--color-destructive-foreground": "#FFFFFF",
    "--color-border": "#E3E1D9", "--color-input": "#8A8679", "--color-ring": "#2457C5", "--color-chart-1": "#2457C5", "--color-chart-2": "#7A7466",
    "--color-chart-3": "#B06A0A", "--color-chart-4": "#7B52A8", "--color-chart-5": "#0F7391", "--color-sidebar": "#1C1B18",
    "--color-sidebar-foreground": "#F4F3EF", "--color-sidebar-primary": "#7FA6F0", "--color-sidebar-primary-foreground": "#1C1B18",
    "--color-sidebar-accent": "#2C2A25", "--color-sidebar-accent-foreground": "#F4F3EF", "--color-sidebar-border": "#3B3930", "--color-sidebar-ring": "#7FA6F0",
    "--color-good": "#23704A", "--color-good-ground": "#E3F1E9", "--color-bad": "#B3261E", "--color-bad-ground": "#FBE7E4", "--color-warn": "#A35200", "--color-warn-ground": "#FCECD8", "--color-target-band": "#E9E7E0",
    "--radius": "8px", "--radius-card": "12px", "--radius-control": "8px",
    "--shadow-card": "0px 1px 2px 0px #1C1B180D, 0px 4px 12px -4px #1C1B1812",
  },
  dark: {
    "--color-background": "#131210", "--color-foreground": "#F0EEE8", "--color-card": "#1C1B18", "--color-card-foreground": "#F0EEE8",
    "--color-popover": "#262521", "--color-popover-foreground": "#F0EEE8", "--color-primary": "#F0EEE8", "--color-primary-foreground": "#1C1B18",
    "--color-secondary": "#2C2A25", "--color-secondary-foreground": "#F0EEE8", "--color-muted": "#262521", "--color-muted-foreground": "#AAA698",
    "--color-accent": "#34322B", "--color-accent-foreground": "#F0EEE8", "--color-destructive": "#F07A6C", "--color-destructive-foreground": "#1C1B18",
    "--color-border": "#34322B", "--color-input": "#757165", "--color-ring": "#7FA6F0", "--color-chart-1": "#7FA6F0", "--color-chart-2": "#9D998B",
    "--color-chart-3": "#E3AB4F", "--color-chart-4": "#B996DD", "--color-chart-5": "#55BCCB", "--color-sidebar": "#0B0B09",
    "--color-sidebar-foreground": "#F0EEE8", "--color-sidebar-primary": "#7FA6F0", "--color-sidebar-primary-foreground": "#1C1B18",
    "--color-sidebar-accent": "#23211D", "--color-sidebar-accent-foreground": "#F0EEE8", "--color-sidebar-border": "#2C2A25", "--color-sidebar-ring": "#7FA6F0",
    "--color-good": "#9BE5BD", "--color-good-ground": "#15301F", "--color-bad": "#F07A6C", "--color-bad-ground": "#3A1D1A", "--color-warn": "#F2A24A", "--color-warn-ground": "#3B2410", "--color-target-band": "#2C2A25",
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// Values: one parser per kind, each returning the plain form or null.

const HEX_COLOUR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const RGB_COLOUR = /^rgb\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*\)$/i;
const OKLCH_COLOUR = /^oklch\(\s*(\d{1,3}(?:\.\d+)?)(%?)\s+(\d(?:\.\d+)?)\s+(\d{1,3}(?:\.\d+)?)\s*\)$/i;
const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase()}`;

/** A colour written as #RGB, #RRGGBB, rgb(r g b) or oklch(L C H), as #RRGGBB in capitals; null for anything else (alpha,
 * names, var(), url(), functions). oklch is mapped into sRGB and clipped. */
export function parseColour(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 60) return null;
  const s = input.trim();
  if (HEX_COLOUR.test(s)) return (s.length === 4 ? `#${[...s.slice(1)].map((c) => c + c).join("")}` : s).toUpperCase();
  const rgb = RGB_COLOUR.exec(s);
  if (rgb) { const v = rgb.slice(1).map(Number); return v.every((n) => n <= 255) ? toHex(v) : null; }
  const ok = OKLCH_COLOUR.exec(s);
  if (!ok) return null;
  const L = Number(ok[1]) / (ok[2] ? 100 : 1), C = Number(ok[3]), H = (Number(ok[4]) * Math.PI) / 180;
  if (L < 0 || L > 1 || C > 0.5 || Number(ok[4]) > 360) return null;
  const a = C * Math.cos(H), b = C * Math.sin(H);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, sx = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * sx, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * sx, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * sx];
  return toHex(lin.map((c) => { const v = Math.max(0, Math.min(1, c)); return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055); }));
}

const PX = /^(-?\d{1,3}(?:\.\d{1,2})?)px$/;
const px = (s: string, lo: number, hi: number): number | null => { const m = PX.exec(s); if (!m) return null; const n = Number(m[1]); return n >= lo && n <= hi ? n : null; };

/** A shadow of one to three layers, `x y blur [spread] #RRGGBB[AA]` in px (offsets -64 to 64, blur 0 to 96, spread -32 to
 * 32), as its canonical text; null for anything else (inset, var(), url(), other units, other colours). */
export function parseShadow(input: unknown): string | null {
  if (typeof input !== "string" || input.length > MAX_VALUE_LENGTH) return null;
  const layers = input.split(",").map((l) => l.trim());
  if (layers.length < 1 || layers.length > 3) return null;
  const out: string[] = [];
  for (const layer of layers) {
    const parts = layer.split(/\s+/);
    const colour = parts.pop() ?? "";
    if (parts.length < 3 || parts.length > 4 || !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(colour)) return null;
    const [x, y, blur, spread] = [px(parts[0], -64, 64), px(parts[1], -64, 64), px(parts[2], 0, 96), parts[3] === undefined ? 0 : px(parts[3], -32, 32)];
    if (x === null || y === null || blur === null || spread === null) return null;
    out.push(`${x}px ${y}px ${blur}px ${spread}px ${colour.toUpperCase()}`);
  }
  return out.join(", ");
}

/** A length in px from 0 to 32, as its canonical text; null otherwise. */
export function parseRadius(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 12) return null;
  const n = px(input.trim(), 0, 32);
  return n === null ? null : `${n}px`;
}

/** One value of one variable in its plain form, or a reason it is refused. */
function cleanValue(name: string, value: unknown, dark: boolean): { value: string } | { reason: string } {
  if (typeof value !== "string") return { reason: "the value is not text" };
  if (value.length > MAX_VALUE_LENGTH) return { reason: `the value is longer than ${MAX_VALUE_LENGTH} characters` };
  if (COLOUR_SET.has(name)) {
    const c = parseColour(value);
    return c ? { value: c } : { reason: "not a colour in a notation Ziffr reads (#RRGGBB, #RGB, rgb(r g b) or oklch(L C H), no transparency)" };
  }
  if (dark) return { reason: "only colours have a dark value" };
  if ((APP_LOOK_FONTS as readonly string[]).includes(name)) {
    return fontOf(value as FontId) ? { value } : { reason: "not one of Ziffr's fonts" };
  }
  if ((APP_LOOK_RADII as readonly string[]).includes(name)) {
    const r = parseRadius(value);
    return r ? { value: r } : { reason: "a corner size is a number of px from 0 to 32, such as 8px" };
  }
  const s = parseShadow(value);
  return s ? { value: s } : { reason: "a shadow is one to three layers of x, y, blur and optional spread in px, then a #RRGGBB or #RRGGBBAA colour" };
}

// ---------------------------------------------------------------------------------------------------------------------
// Dark values worked out from light ones (the Theme's method: keep the hue, put surfaces on dark grounds, lift accents).

const isDarkColour = (c: string) => toHsl(c)[2] < 0.43;
const TEXT_ON: Record<string, string> = {
  "--color-foreground": "--color-background", "--color-card-foreground": "--color-card", "--color-popover-foreground": "--color-popover",
  "--color-primary-foreground": "--color-primary", "--color-secondary-foreground": "--color-secondary", "--color-muted-foreground": "--color-card",
  "--color-accent-foreground": "--color-accent", "--color-destructive-foreground": "--color-destructive", "--color-sidebar-foreground": "--color-sidebar",
  "--color-sidebar-primary-foreground": "--color-sidebar-primary", "--color-sidebar-accent-foreground": "--color-sidebar-accent",
};
const LIFTED = new Set(["--color-primary", "--color-ring", "--color-destructive", "--color-sidebar-primary", "--color-sidebar-ring", "--color-good", "--color-bad", "--color-warn", ...[1, 2, 3, 4, 5].map((i) => `--color-chart-${i}`)]);

/** The dark value of a light colour variable: surfaces go to a dark ground of their own hue (a dark surface stays),
 * text goes pale (or dark on a pale fill), accents are lifted until they read on the dark card. Not checked here. */
function workedOut(name: string, light: string, dark: Record<string, string>): string {
  const [h, s, l] = toHsl(light);
  const tint = Math.min(s, 0.25);
  if (TEXT_ON[name]) {
    const ground = dark[TEXT_ON[name]];
    return ground ? onFill(ground) : isDarkColour(light) ? fromHsl(h, tint * 0.5, 0.93) : fromHsl(h, tint, 0.1);
  }
  if (LIFTED.has(name)) return readableOn(fromHsl(h, Math.min(s, 0.85), Math.max(l, 0.66)), dark["--color-card"] ?? "#1C1B18", 4.5);
  if (name === "--color-input") return readableOn(fromHsl(h, tint, 0.45), dark["--color-card"] ?? "#1C1B18", 3.3);
  return isDarkColour(light) ? light : fromHsl(h, tint, 0.07 + (1 - l) * 0.4);
}

/** Both sets in full: the default overlaid with the look's values, each colour without a dark value worked out from its
 * own light value (colours the look does not touch keep the default's dark value). */
export function resolveAppLook(look: AppLook): ResolvedLook {
  const light = { ...DEFAULT_APP_LOOK.light, ...look.light };
  const dark: Record<string, string> = { ...DEFAULT_APP_LOOK.dark, ...look.dark };
  // Grounds first, then the text and fills that sit on them, so a text colour reads on the ground it ends up on.
  const worked = Object.keys(look.light).filter((n) => COLOUR_SET.has(n) && !(n in look.dark));
  for (const n of worked.filter((n) => !TEXT_ON[n])) dark[n] = workedOut(n, light[n], dark);
  for (const n of worked.filter((n) => TEXT_ON[n])) dark[n] = workedOut(n, light[n], dark);
  // A text colour whose ground changed but which was not itself set follows the ground.
  for (const [text, ground] of Object.entries(TEXT_ON)) if (!(text in look.dark) && !worked.includes(text) && (ground in look.dark || worked.includes(ground))) dark[text] = readableOn(dark[text], dark[ground]);
  return { light, dark };
}

// ---------------------------------------------------------------------------------------------------------------------
// Contrast: a pair that fails is refused with its reason.

/** The pairs checked: [text or outline, ground, needed ratio]. 4.5 for text, 3 for outlines and large things. */
export const CONTRAST_PAIRS: readonly (readonly [string, string, number])[] = [
  ["--color-foreground", "--color-background", 4.5], ["--color-card-foreground", "--color-card", 4.5], ["--color-popover-foreground", "--color-popover", 4.5],
  ["--color-secondary-foreground", "--color-secondary", 4.5], ["--color-accent-foreground", "--color-accent", 4.5], ["--color-muted-foreground", "--color-background", 4.5],
  ["--color-muted-foreground", "--color-card", 4.5], ["--color-muted-foreground", "--color-muted", 4.5], ["--color-foreground", "--color-target-band", 4.5],
  ["--color-primary-foreground", "--color-primary", 4.5], ["--color-destructive-foreground", "--color-destructive", 4.5],
  ["--color-sidebar-foreground", "--color-sidebar", 4.5], ["--color-sidebar-accent-foreground", "--color-sidebar-accent", 4.5], ["--color-sidebar-primary-foreground", "--color-sidebar-primary", 4.5],
  ["--color-good", "--color-good-ground", 4.5], ["--color-bad", "--color-bad-ground", 4.5], ["--color-good", "--color-card", 4.5], ["--color-bad", "--color-card", 4.5],
  ["--color-warn", "--color-warn-ground", 4.5], ["--color-warn", "--color-card", 4.5],
  ["--color-ring", "--color-background", 3], ["--color-ring", "--color-card", 3], ["--color-sidebar-ring", "--color-sidebar", 3], ["--color-input", "--color-card", 3],
  ["--color-sidebar-primary", "--color-sidebar", 3], ["--color-destructive", "--color-card", 3], ["--color-destructive", "--color-background", 3],
  ["--color-good-ground", "--color-card", 1.05],
  ["--color-primary", "--color-card", 3], ["--color-chart-1", "--color-card", 3], ["--color-chart-2", "--color-card", 3], ["--color-chart-3", "--color-card", 3],
  ["--color-chart-4", "--color-card", 3], ["--color-chart-5", "--color-card", 3],
];

/** The contrast refusals of a resolved look, light and dark: each says which pair, in which Appearance, the ratio and the need. */
export function contrastRefusals(r: ResolvedLook, derived: ReadonlySet<string> = new Set()): AppLookRefusal[] {
  const out: AppLookRefusal[] = [];
  for (const [mode, set] of [["light", r.light], ["dark", r.dark]] as const) {
    for (const [fg, bg, min] of CONTRAST_PAIRS) {
      const a = set[fg], b = set[bg];
      if (!a || !b) continue;
      const ratio = contrastRatio(a, b);
      if (ratio >= min) continue;
      const why = mode === "dark" && (derived.has(fg) || derived.has(bg)) ? " (the dark value was worked out from the light one; give a dark value of your own)" : "";
      out.push({ name: fg, reason: `${fg} on ${bg} reads ${ratio.toFixed(2)} : 1 in ${mode}, it needs ${min} : 1${why}` });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// The validator.

const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;

/** Refusal reasons hold untrusted text (a cut-off name from the input): render them as text only, never as HTML.
 * Reads untrusted input `{ light?: {...}, dark?: {...} }` (a bare map of names to values counts as light). Returns the
 * cleaned look and the full resolved sets, or every refusal with its reason: an unknown name, a value of the wrong kind,
 * an oversize input, and any contrast pair that fails. Nothing is stored or drawn from a refused look. */
export function validateAppLook(input: unknown): { ok: true; look: AppLook; resolved: ResolvedLook } | { ok: false; refusals: AppLookRefusal[] } {
  const refusals: AppLookRefusal[] = [];
  if (!isPlain(input)) return { ok: false, refusals: [{ name: null, reason: "an App Look is an object of variable names and values" }] };
  const keyed = "light" in input || "dark" in input;
  const maps: Record<"light" | "dark", unknown> = keyed ? { light: input.light ?? {}, dark: input.dark ?? {} } : { light: input, dark: {} };
  // Cap the refusals for unknown parts: a hostile input must not make a long list.
  if (keyed) for (const k of Object.keys(input).filter((k) => k !== "light" && k !== "dark").slice(0, 20)) refusals.push({ name: null, reason: `unknown part "${k.slice(0, 40)}": an App Look has only light and dark values` });
  const look: AppLook = { light: {}, dark: {} };
  for (const mode of ["light", "dark"] as const) {
    const m = maps[mode];
    if (!isPlain(m)) { refusals.push({ name: null, reason: `the ${mode} values are not an object` }); continue; }
    const keys = Object.keys(m);
    if (keys.length > MAX_ENTRIES) { refusals.push({ name: null, reason: `more than ${MAX_ENTRIES} ${mode} values` }); continue; }
    for (const name of keys) {
      if (!APP_LOOK_NAMES.includes(name)) { refusals.push({ name: null, reason: `"${name.slice(0, 40)}" is not a variable an App Look may set` }); continue; }
      const v = cleanValue(name, m[name], mode === "dark");
      if ("reason" in v) refusals.push({ name, reason: `${name}: ${v.reason}` }); else look[mode][name] = v.value;
    }
  }
  if (refusals.length) return { ok: false, refusals };
  for (const n of Object.keys(look.dark)) if (!(n in look.light) && !COLOUR_SET.has(n)) delete look.dark[n];
  const resolved = resolveAppLook(look);
  const derived = new Set(Object.keys(look.light).filter((n) => COLOUR_SET.has(n) && !(n in look.dark)));
  const failed = contrastRefusals(resolved, derived);
  return failed.length ? { ok: false, refusals: failed } : { ok: true, look, resolved };
}

// ---------------------------------------------------------------------------------------------------------------------
// What reaches the browser.

/** The runtime custom property a variable sets: Tailwind's `--color-x` is read by the app as `--x` (globals.css maps it). */
export const runtimeName = (name: string): string => (COLOUR_SET.has(name) ? `--${name.slice("--color-".length)}` : name);

/** The custom properties to put on the page for a cleaned look: only the variables it sets (a colour counts when it has a
 * light or a dark value), a colour as `light-dark(light, dark)` from the SAME resolved sets the contrast check ran on, a font as its stack, and the stylesheets the fonts need. Values are read again here, so
 * nothing but a hex colour, a known font, a px length or a canonical shadow can be written out whatever the caller held.
 * This re-checks the FORM of each value, not contrast: only a look that passed `validateAppLook` may be stored or passed in. */
export function appLookVars(look: AppLook): { vars: Record<string, string>; fonts: string[] } {
  const vars: Record<string, string> = {};
  const fonts: string[] = [];
  const resolved = resolveAppLook(look);
  const names = new Set([...Object.keys(look.light), ...Object.keys(look.dark).filter((n) => COLOUR_SET.has(n))]);
  for (const name of names) {
    if (!APP_LOOK_NAMES.includes(name)) continue;
    if (COLOUR_SET.has(name)) {
      // A dark-only colour pairs with the light value that was checked (the default's, or the look's).
      const l = parseColour(resolved.light[name]), d = parseColour(resolved.dark[name]);
      if (l && d) vars[runtimeName(name)] = `light-dark(${l}, ${d})`;
      continue;
    }
    const v = cleanValue(name, look.light[name], false);
    if ("reason" in v) continue;
    if ((APP_LOOK_FONTS as readonly string[]).includes(name)) {
      const f = fontOf(v.value as FontId);
      if (f) { vars[name] = f.stack; if (f.href) fonts.push(f.href); }
    } else vars[name] = v.value;
  }
  return { vars, fonts: [...new Set(fonts)] };
}
