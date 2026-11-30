// The dark variant of a Theme (GLOSSARY: Theme, Appearance; ticket #583, spec 0074): what dark colours must keep, and
// the ones worked out from a light Theme's colours. Never inverted: the grounds are dark tints of the Theme's own hue,
// accents and data colours are lifted until they read. Here, so `npx @ziffr/pack check` and the server run one copy. Pure.

const HEX6 = /^#[0-9a-fA-F]{6}$/;
/** The colours of a dark variant, besides its data colours. */
export const DARK_KEYS = ["canvas", "surface", "ink", "muted", "rule", "accent", "good", "bad", "band"] as const;
/** Every colour a dark variant needs. */
export type DarkColours = Record<(typeof DARK_KEYS)[number], string> & { data: string[] };
/** The colours of Slide Elements a Theme may name: a dark panel, the words and the accent on it, and a pale accent. */
export type PanelColours = Partial<Record<"cover" | "coverText" | "coverAccent" | "soft", string>>;
/** What a light Theme's cover is drawn from; the dark variant keeps it unless the dark colours name another. */
export type LightCover = Pick<DarkColours, "surface" | "ink" | "accent"> & PanelColours;
/** The colours of a light Theme that a dark variant is worked out from. */
export type LightColours = Pick<DarkColours, "surface" | "accent" | "good" | "bad" | "data">;

const channel = (n: number) => { const c = n / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const rgb = (h: string): [number, number, number] => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hex = ([r, g, b]: number[]) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`;

/** The contrast ratio of two colours written as #RRGGBB (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const l = (h: string) => { const [r, g, bl] = rgb(h); return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(bl); };
  const [hi, lo] = [l(a), l(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Two colours mixed, as a colour of its own: `pct` of the first. Plain hex, so files and PowerPoint can read it. */
export function mixHex(a: string, b: string, pct: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return hex(x.map((v, i) => v * (pct / 100) + y[i] * (1 - pct / 100)));
}

/** The colour, or the nearest shade of it that reads on `ground` at `min` : 1 (darker on a light ground, lighter on a
 * dark one); the plain text colour of the ground when no shade does. */
export function readableOn(color: string, ground: string, min = 4.5): string {
  if (!HEX6.test(color) || !HEX6.test(ground)) return "#000000";
  if (contrastRatio(color, ground) >= min) return color.toUpperCase();
  const target = contrastRatio(ground, "#FFFFFF") > contrastRatio(ground, "#000000") ? 255 : 0;
  const from = rgb(color);
  for (let step = 1; step <= 20; step++) {
    const t = step / 20;
    const shade = hex(from.map((v) => v + (target - v) * t));
    if (contrastRatio(shade, ground) >= min) return shade;
  }
  return target ? "#FFFFFF" : "#000000";
}

/** The designed default dark variant (Ziffr Dark's colours): where a derivation cannot be made to read. */
export const DEFAULT_DARK: DarkColours = {
  canvas: "#0E1014", surface: "#171A21", ink: "#ECEEF2", muted: "#9AA1AD", rule: "#2B303A", accent: "#6C8CFF",
  data: ["#6C8CFF", "#9AA1AD", "#6F7888", "#F2B84B"], good: "#3CCB8A", bad: "#FF7A5C", band: "#222733",
};

/** What a set of dark colours must keep, as in the Standard Theme checks: text and values 4.5 : 1 on cards, text 4.5 : 1
 * behind them, on the target band and on the pale accent, data colours 3 : 1 against cards (WCAG AA). With the `light`
 * colours of its Theme, also the cover's words and accent on the cover, each colour left out filled as a dark
 * Appearance draws it (`themeVars`). Returns the failing pairs. */
export function darkProblems(d: DarkColours & PanelColours, light?: LightCover): string[] {
  const out: string[] = [];
  const panels = [d.cover, d.coverText, d.coverAccent, d.soft].filter((c) => c !== undefined);
  const all = [...DARK_KEYS.map((k) => d[k]), ...d.data, ...panels];
  if (d.data.length < 1 || d.data.length > 6 || !all.every((c) => typeof c === "string" && HEX6.test(c))) return ["the colours are not six-digit hex colours, or there are not one to six data colours"];
  const need = (name: string, a: string, b: string, min: number) => { if (contrastRatio(a, b) < min) out.push(`${name} ${contrastRatio(a, b).toFixed(2)} < ${min}`); };
  for (const k of ["ink", "muted", "accent", "good", "bad"] as const) need(`${k} on cards`, d[k], d.surface, 4.5);
  for (const k of ["ink", "muted"] as const) need(`${k} behind cards`, d[k], d.canvas, 4.5);
  need("ink on the band", d.ink, d.band, 4.5);
  need("ink on soft", d.ink, d.soft ?? mixHex(d.accent, d.surface, 32), 4.5);
  if (light) {
    const designedText = light.coverText ?? light.surface;
    const cover = d.cover ?? light.cover ?? light.ink;
    need("coverText on cover", d.coverText ?? designedText, cover, 4.5);
    need("coverAccent on cover", d.coverAccent ?? light.coverAccent ?? mixHex(light.accent, designedText, 55), cover, 4.5);
  }
  d.data.forEach((c, i) => need(`data ${i + 1} on cards`, c, d.surface, 3));
  return out;
}

/** A #RRGGBB colour as hue (degrees), saturation and lightness (0 to 1). */
export function toHsl(h: string): [number, number, number] {
  const [r, g, b] = rgb(h).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(hue * 60 + 360) % 360, s, l];
}
/** A colour from hue (degrees), saturation and lightness (0 to 1), as #RRGGBB. */
export function fromHsl(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `#${[r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/** Whether a Theme's cards are dark already (the rule `isDark` in Ziffr applies to the surface): it has no dark variant. */
export const darkAlready = (surface: string) => { const [r, g, b] = rgb(surface); return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110; };

/** A dark variant derived from a light Theme's colours: its hue on dark grounds, its accents lifted to read. Not checked. */
function derive(t: LightColours): DarkColours {
  const [hue, sat] = toHsl(t.surface);
  const tint = Math.min(sat, 0.25);
  const ground = (l: number, k = 1) => fromHsl(hue, tint * k, l);
  const surface = ground(0.105);
  const lift = (c: string, floor: number, min: number) => { const [h, s, l] = toHsl(c); return readableOn(fromHsl(h, Math.min(s, 0.85), Math.max(l, floor)), surface, min); };
  return {
    canvas: ground(0.07), surface, ink: ground(0.93, 0.5), muted: readableOn(ground(0.7, 0.6), surface), rule: ground(0.2), band: ground(0.17),
    accent: lift(t.accent, 0.66, 4.5), good: lift(t.good, 0.6, 4.5), bad: lift(t.bad, 0.66, 4.5),
    data: t.data.map((c) => lift(c, 0.62, 3)),
  };
}

/** The dark variant worked out from a light Theme's colours: derived in its own hue, or the designed default where the
 * derived colours do not read. */
export function workedOutDark(t: LightColours): { colours: DarkColours; source: "derived" | "default" } {
  const derived = derive(t);
  return darkProblems(derived).length === 0 ? { colours: derived, source: "derived" } : { colours: DEFAULT_DARK, source: "default" };
}
