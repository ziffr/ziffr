// The app's look on the docs site, so Help does not read as another product: Starlight's variables take their values
// from the Design Tokens (light and dark), and a few shapes follow the app's guide page (/guide).
import { colours } from "../../packages/design-tokens/scripts/build.mjs";

/** Starlight's colour variables for one mode, from the tokens. Starlight names the text colour "white" in both modes. */
function palette(tokens, mode) {
  const c = Object.fromEntries(Object.entries(colours(tokens, mode)).map(([name, v]) => [name, v.hex]));
  const vars = {
    white: c.foreground, black: c.background, text: c.foreground,
    "gray-1": c.foreground, "gray-2": c.foreground, "gray-3": c["muted-foreground"], "gray-4": c.input,
    "gray-5": c.border, "gray-6": c.muted, "gray-7": c.secondary,
    // Ink is the app's primary: buttons and links are ink, not a hue of their own.
    accent: c.primary, "accent-high": c.primary, "accent-low": c.accent, "text-accent": c.primary, "text-invert": c["primary-foreground"],
    "bg-nav": c.background, "bg-sidebar": c.background, "bg-inline-code": c.muted,
    hairline: c.border, "hairline-light": c.border, "hairline-shade": c.border,
  };
  const starlight = Object.entries(vars).map(([name, value]) => `--sl-color-${name}: ${value};`).join(" ");
  return `${starlight} --ziffr-card: ${c.card}; --ziffr-muted: ${c.muted}; --ziffr-ring: ${c.ring};`;
}

/** The whole stylesheet, unlayered so it wins over Starlight's own layers. @param {object} tokens parsed tokens.json */
export function appLook(tokens) {
  return `
:root, ::backdrop { ${palette(tokens, "dark")} --sl-font: "Inter Variable"; --sl-font-mono: "Geist Mono Variable"; }
:root[data-theme="light"], [data-theme="light"] ::backdrop { ${palette(tokens, "light")} }
/* The app's type scale. */
:root { --sl-text-h1: 2.074rem; --sl-text-h2: 1.44rem; --sl-text-h3: 1.2rem; }
h1, h2, h3, .site-title { letter-spacing: -0.02em; }
h1, h2, h3 { font-weight: 600; }
.site-title { color: var(--sl-color-white); font-size: 1rem; gap: 8px; }
.site-title img { height: 28px; width: 28px; }
.sidebar-content a { border-radius: 8px; }
.sidebar-content a[aria-current="page"], .sidebar-content a[aria-current="page"]:hover, .sidebar-content a[aria-current="page"]:focus { background: var(--ziffr-muted); color: var(--sl-color-white); font-weight: 500; }
.sidebar-content a:hover { background: var(--ziffr-muted); }
.sl-link-card, .card, .pagination-links a { background: var(--ziffr-card); border-color: var(--sl-color-hairline); border-radius: 12px; box-shadow: none; }
.sl-link-card:hover { background: var(--ziffr-muted); border-color: var(--sl-color-gray-4); }
.sl-link-button { border-radius: 8px; }
site-search button[data-open-modal] { background: var(--ziffr-card); border-radius: 8px; }
:focus-visible { outline: 2px solid var(--ziffr-ring); outline-offset: 2px; }
`;
}
