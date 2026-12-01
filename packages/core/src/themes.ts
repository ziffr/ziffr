// Themes (GLOSSARY: Theme): a theme becomes CSS custom properties on the element that holds content.
// Widgets, stories and slides only use tokens, so one wrapper repaints all of them. Pure.
import type { SlideTone } from "@ziffr/pack/slide-element";
import { mixHex } from "@ziffr/pack/theme-dark";
import type { FontId, SlideDesign, Theme, ThemeDarkColours, ThemeSlides, ThemeTokens } from "./types";

type Font = { label: string; stack: string; href?: string; /** The name PowerPoint looks for. */ office: string; kind: "sans" | "serif" | "mono" };
const G = (family: string) => `https://fonts.googleapis.com/css2?family=${family}&display=swap`;
// A font Ziffr serves itself, from apps/web/public/fonts, its licence beside it. Relative, so it comes from this Installation.
const OWN = (id: FontId) => `/fonts/${id}/font.css`;

/** A font a Theme can be given today. */
type OfferedFontId = Exclude<FontId, "general-sans">;

/** The fonts a Theme can use, with the stylesheet that loads them and the name PowerPoint knows. */
export const FONTS: Record<OfferedFontId, Font> = {
  inter: { label: "Inter", stack: '"Inter", ui-sans-serif, system-ui, sans-serif', href: G("Inter:wght@400;500;600;700"), office: "Inter", kind: "sans" },
  "ibm-plex-sans": { label: "IBM Plex Sans", stack: '"IBM Plex Sans", ui-sans-serif, system-ui, sans-serif', href: G("IBM+Plex+Sans:wght@400;500;600;700"), office: "IBM Plex Sans", kind: "sans" },
  "libre-franklin": { label: "Libre Franklin", stack: '"Libre Franklin", ui-sans-serif, system-ui, sans-serif', href: G("Libre+Franklin:wght@400;500;600;700"), office: "Libre Franklin", kind: "sans" },
  "source-serif": { label: "Source Serif", stack: '"Source Serif 4", Georgia, serif', href: G("Source+Serif+4:wght@400;600;700"), office: "Source Serif 4", kind: "serif" },
  playfair: { label: "Playfair Display", stack: '"Playfair Display", Georgia, serif', href: G("Playfair+Display:wght@500;600;700"), office: "Playfair Display", kind: "serif" },
  georgia: { label: "Georgia", stack: "Georgia, serif", office: "Georgia", kind: "serif" },
  arial: { label: "Arial", stack: "Arial, Helvetica, sans-serif", office: "Arial", kind: "sans" },
  "geist-mono": { label: "Geist Mono", stack: '"Geist Mono", ui-monospace, monospace', href: G("Geist+Mono:wght@400"), office: "Consolas", kind: "mono" },
  "ibm-plex-mono": { label: "IBM Plex Mono", stack: '"IBM Plex Mono", ui-monospace, monospace', href: G("IBM+Plex+Mono:wght@400;500"), office: "IBM Plex Mono", kind: "mono" },
  geologica: { label: "Geologica", stack: '"Geologica", ui-sans-serif, system-ui, sans-serif', href: OWN("geologica"), office: "Geologica", kind: "sans" },
  "geologica-sharp": { label: "Geologica Sharp", stack: '"Geologica Sharp", ui-sans-serif, system-ui, sans-serif', href: OWN("geologica-sharp"), office: "Geologica", kind: "sans" },
  "bricolage-grotesque": { label: "Bricolage Grotesque", stack: '"Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif', href: OWN("bricolage-grotesque"), office: "Bricolage Grotesque", kind: "sans" },
  "bricolage-condensed": { label: "Bricolage Grotesque Condensed", stack: '"Bricolage Grotesque Condensed", "Arial Narrow", ui-sans-serif, system-ui, sans-serif', href: OWN("bricolage-condensed"), office: "Bricolage Grotesque", kind: "sans" },
  newsreader: { label: "Newsreader", stack: '"Newsreader", Georgia, serif', href: OWN("newsreader"), office: "Newsreader", kind: "serif" },
};

/** The font a saved or filed id stands for. `general-sans` is offered no longer, but Themes, Theme files, Packs and
 * Snapshots may still name it: it is shown and drawn as Inter. Every reader of a font id goes through here. */
export const currentFont = (id: FontId): OfferedFontId => (id === "general-sans" ? "inter" : id);

/** What Ziffr knows of the font a Theme names, or undefined for an id it does not know. */
export function fontOf(id: FontId | undefined): Font | undefined {
  const now = id && currentFont(id);
  return now && Object.hasOwn(FONTS, now) ? FONTS[now] : undefined;
}

/** A Theme's tokens with each font id as it is offered today (`currentFont`). */
export const withCurrentFonts = (t: ThemeTokens): ThemeTokens => ({ ...t, fontHeading: currentFont(t.fontHeading), fontBody: currentFont(t.fontBody), fontFigures: currentFont(t.fontFigures) });

/** A colour as stored in a Theme: # and six hex digits. */
export const HEX = /^#[0-9a-fA-F]{6}$/;

/** The theme a dashboard or deck uses: its own, or the team default. */
export function themeFor(themes: Theme[], id: number | null | undefined): Theme | undefined {
  return themes.find((t) => t.id === id) ?? themes.find((t) => t.is_default) ?? themes[0];
}

/** What a deck draws behind every slide: the theme's slide part in its colours, the deck's footer if it has one. Always
 * the designed colours: a file people open (PowerPoint, an image) looks the same whoever made it and in whichever
 * Appearance (#583); the screens that follow the viewer pass `tokensForViewer(...)` colours in a Theme of their own. */
export function slideDesign(theme: Theme | undefined, footer?: string | null): SlideDesign | null {
  if (!theme) return null;
  return { ...theme.slides, footer: footer ?? theme.slides.footer, background_color: theme.tokens.surface, text_color: theme.tokens.ink };
}

const mix = (a: string, b: string, pct: number) => `color-mix(in oklab, ${a} ${pct}%, ${b})`;

/** Two colours mixed, as plain hex: the one copy is the Theme file checks' own. */
export { mixHex };

/** Every colour a Slide Element may name (spec 0057), and the pale tint behind an off-target row, as plain hex. A Theme
 * that names no cover colours gets them from its own: its darker end as the cover, its other end for the words on it. */
export function slideTones(t: ThemeTokens): Record<SlideTone | "bad-soft", string> {
  const dark = isDark(t);
  const cover = t.cover ?? (dark ? t.band : t.ink);
  const coverText = t.coverText ?? (dark ? t.ink : t.surface);
  return {
    ink: t.ink, muted: t.muted, rule: t.rule, surface: t.surface, canvas: t.canvas, band: t.band, accent: t.accent, good: t.good, bad: t.bad,
    data: t.data[0] ?? t.accent,
    cover,
    "cover-text": coverText,
    "cover-accent": t.coverAccent ?? mixHex(t.accent, coverText, 55),
    soft: t.soft ?? mixHex(t.accent, t.surface, 32),
    "bad-soft": mixHex(t.bad, t.surface, 8),
  };
}

/** CSS custom properties and the two direct styles a theme sets on the element that holds content: every shadcn colour
 * name of @ziffr/design-tokens, Ziffr's own beside them, the fonts and the radii (spec 0079). With `dark` (the Theme's
 * dark variant, #583) every colour is `light-dark(designed, dark)`: the browser picks by the colour scheme the page
 * inherits from the viewer's Appearance, so the first paint is right with no script. Without it the Theme is always as
 * designed. */
export function themeVars(t: ThemeTokens, dark?: ThemeDarkColours | null): Record<string, string | number | undefined> {
  // The colours Slide Elements name. In the dark variant the cover stays as designed (it is a dark panel already) unless
  // the dark colours name it; the rest follows the dark colours.
  const designed = slideTones(t);
  const darkTones = dark ? { ...slideTones({ ...t, ...dark, soft: dark.soft }), cover: dark.cover ?? designed.cover, "cover-text": dark.coverText ?? designed["cover-text"], "cover-accent": dark.coverAccent ?? designed["cover-accent"] } : null;
  const tones = Object.fromEntries((Object.keys(designed) as (keyof typeof designed)[]).map((k) => [`--tone-${k}`, darkTones && darkTones[k] !== designed[k] ? `light-dark(${designed[k]}, ${darkTones[k]})` : designed[k]]));
  const pick = (k: "canvas" | "surface" | "ink" | "muted" | "rule" | "accent" | "good" | "bad" | "band", base: string = t[k]) => (dark ? `light-dark(${base}, ${dark[k]})` : base);
  const dataAt = (i: number, fallback: string) => (dark && t.data[i] ? `light-dark(${t.data[i]}, ${dark.data[i] ?? dark.data[dark.data.length - 1]})` : t.data[i] ?? fallback);
  t = { ...t, canvas: pick("canvas"), surface: pick("surface"), ink: pick("ink"), muted: pick("muted"), rule: pick("rule"), accent: pick("accent"), good: pick("good"), bad: pick("bad"), band: pick("band"), data: [0, 1, 2, 3, 4].map((i) => dataAt(i, "")).filter(Boolean) };
  const heading = fontOf(t.fontHeading)?.stack ?? FONTS.inter.stack;
  const body = fontOf(t.fontBody)?.stack ?? FONTS.inter.stack;
  const figures = fontOf(t.fontFigures)?.stack ?? body;
  const quiet = mix(t.ink, t.surface, 5);
  const hover = mix(t.ink, t.surface, 9);
  // A Theme may name fewer than five data colours: the rest come from its other colours.
  const chart = [t.ink, t.muted, t.rule, t.muted, t.accent].map((fallback, i) => [`--chart-${i + 1}`, t.data[i] ?? fallback]);
  const vars: Record<string, string | number | undefined> = {
    "--background": t.canvas, "--foreground": t.ink, "--card": t.surface, "--card-foreground": t.ink,
    // Popups opened from a themed area take these with them (apps/web components/ui/themed-portal.tsx).
    "--popover": t.surface, "--popover-foreground": t.ink, "--primary": t.ink, "--primary-foreground": t.surface,
    "--secondary": hover, "--secondary-foreground": t.ink, "--muted": quiet, "--muted-foreground": t.muted,
    "--accent": hover, "--accent-foreground": t.ink, "--destructive": t.bad, "--destructive-foreground": t.surface,
    "--border": t.rule, "--input": t.muted, "--ring": t.accent,
    ...Object.fromEntries(chart),
    "--sidebar": t.surface, "--sidebar-foreground": t.ink, "--sidebar-primary": t.ink, "--sidebar-primary-foreground": t.surface,
    "--sidebar-accent": hover, "--sidebar-accent-foreground": t.ink, "--sidebar-border": t.rule, "--sidebar-ring": t.accent,
    "--good": t.good, "--good-ground": mix(t.good, t.surface, 10), "--bad": t.bad, "--bad-ground": mix(t.bad, t.surface, 8),
    "--target-band": t.band, "--slide-soft": tones["--tone-soft"],
    "--font-heading": heading, "--font-sans": body, "--font-mono": figures, "--font-deck": body,
    "--tl-font-sans": body, "--tl-font-serif": heading,
    ...tones, "--slide-heading": heading, "--slide-body": body,
    // The Theme's radius is a card's; controls take two thirds of it, as in Ziffr's own tokens.
    "--radius-card": `${t.radius}px`, "--radius-control": `${Math.round((t.radius * 2) / 3)}px`, "--radius": `${Math.round((t.radius * 2) / 3)}px`,
    // A hairline and a soft shadow are what `.stock` draws by itself (globals.css); only plain cards take the edge away.
    ...(t.cards === "plain" ? { "--card-edge": "none" } : {}),
  };
  return { ...vars, color: t.ink, fontFamily: body };
}

/** Stylesheets for the theme's web fonts. */
export const fontHrefs = (t: ThemeTokens) => [...new Set([t.fontHeading, t.fontBody, t.fontFigures].map((f) => fontOf(f)?.href).filter(Boolean) as string[])];

/** Is a theme light? Decides things like the tldraw canvas mode. */
export function isDark(t: ThemeTokens) {
  const n = parseInt(t.surface.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
}

/** The Theme every new Workspace starts with: Coral, with nothing of any other workspace (no logo, no footer). */
export const STARTER_THEME: { name: string; tokens: ThemeTokens; slides: ThemeSlides } = {
  name: "Coral",
  tokens: {
    canvas: "#F0EBE7", surface: "#FDFBF8", ink: "#221B19", muted: "#615955", rule: "#D9D3CF", accent: "#BB3D31",
    data: ["#312926", "#8C7B6E", "#C7BFBA", "#5E7C6B"], good: "#21763C", bad: "#BE2323", band: "#E8E1DD",
    // Figures in the body font (with tabular digits): monospaced numbers read like code.
    fontHeading: "inter", fontBody: "inter", fontFigures: "inter", radius: 8, cards: "paper",
  },
  slides: { background_image: null, logo: null, logo_ratio: 3, logo_position: "top-right", logo_width: 140, footer: "", show_slide_number: true, title_size: 56, body_size: 24 },
};
