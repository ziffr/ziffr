// The dark variant of a Theme (GLOSSARY: Theme, Appearance; ticket #583): the colours a dashboard or deck wears when the
// viewer's Appearance is dark and the Theme "follows the viewer's Appearance". A Standard Theme or a ziffr.theme/3 file
// carries a designed one; any other Theme gets one derived from its own colours; a derived one that fails the contrast
// checks is replaced by the designed default. A Theme that is dark already has no variant. The colour maths lives in
// @ziffr/pack (MIT), which checks a file's dark colours with it (spec 0074). Pure.
import { DARK_KEYS, darkAlready, darkProblems, workedOutDark } from "@ziffr/pack/theme-dark";
import { SLIDE_COLOR_NAMES } from "@ziffr/pack/theme-file";
import type { ThemeDarkColours, ThemeTokens } from "./types";

export { DEFAULT_DARK, darkProblems, fromHsl, toHsl } from "@ziffr/pack/theme-dark";

const HEX6 = /^#[0-9a-fA-F]{6}$/;

/** The dark colours of a stored Theme, checked and in capitals, or null when they are not valid colours. A colour of
 * Slide Elements is optional and kept only when valid. */
export function cleanDark(d: unknown): ThemeDarkColours | null {
  const o = d as Partial<ThemeDarkColours> | null;
  if (!o || typeof o !== "object") return null;
  if (!DARK_KEYS.every((k) => typeof o[k] === "string" && HEX6.test(o[k] as string))) return null;
  if (!Array.isArray(o.data) || o.data.length < 1 || o.data.length > 6 || !o.data.every((c) => typeof c === "string" && HEX6.test(c))) return null;
  return {
    ...(Object.fromEntries(DARK_KEYS.map((k) => [k, (o[k] as string).toUpperCase()])) as Record<(typeof DARK_KEYS)[number], string>),
    ...Object.fromEntries(SLIDE_COLOR_NAMES.flatMap((k) => (typeof o[k] === "string" && HEX6.test(o[k]) ? [[k, o[k].toUpperCase()]] : []))),
    data: o.data.map((c) => c.toUpperCase()),
  };
}

/** Where a dark variant came from: the Theme's own `dark` colours, derived from its colours, or the designed default. */
export type DarkSource = "designed" | "derived" | "default";

/** The dark variant a Theme wears, or null when its cards are dark already (it looks the same in either Appearance). */
export function darkOf(t: ThemeTokens): { colours: ThemeDarkColours; source: DarkSource } | null {
  if (darkAlready(t.surface)) return null;
  const own = cleanDark(t.dark);
  if (own && darkProblems(own, t).length === 0) return { colours: own, source: "designed" };
  return workedOutDark(t);
}

/** Whether the Theme goes dark with the viewer's Appearance: the default, unless it says "always as designed". */
export const followsAppearance = (t: ThemeTokens): boolean => t.appearance !== "fixed";

/** The tokens to draw with for a viewer: the designed ones, or with the dark colours laid over them when the Theme follows
 * the Appearance and the viewer's is dark. Used where colours must be plain values (slides, the canvas mode). */
export function tokensForViewer(t: ThemeTokens, viewerDark: boolean): ThemeTokens {
  const d = viewerDark && followsAppearance(t) ? darkOf(t) : null;
  return d ? { ...t, ...d.colours } : t;
}
