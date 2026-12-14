// The Workspace's own look in Ziffr's frame (GLOSSARY: Theme, Workspace; spec 0098 decision 18, ticket #2396): what of the
// Workspace's default Theme the app's sidebar, top bar, buttons and focus rings wear, and its logo as an address. Only the
// accent, the two fonts and the logo go to the browser (AGENTS.md rule 3), never the Theme row. A Theme that is still
// Ziffr's starter changes nothing, so a Workspace that never chose a look keeps the app as it is. Every colour is held to
// 4.5 : 1 on the frame's own ground, light and dark, so a brand colour that is too pale to read is shown as a readable
// shade of itself. Server only.
import { db } from "./db";
import type { Actor } from "./actor";
import { publicLook } from "./brand-logo";
import { withFontSet } from "./font-sets";
import { onFill, readableOn, themeLook } from "./theme-look";
import { cleanSlides, cleanTokens } from "./theme-tokens";
import { darkOf, followsAppearance } from "./theme-dark";
import { STARTER_THEME } from "./standard-themes";
import { fontHrefs, fontOf } from "./themes";
import type { Theme } from "./types";

/** What the frame wears for a Workspace: custom properties to set on the page, the font stylesheets they need, the logo
 * address (or null) and the Workspace's name for the logo's text. */
export type FrameBrand = { name: string; logo: string | null; vars: Record<string, string>; fonts: string[] };

// The frame's own grounds (design tokens: the page background in light and in dark) that a colour must read on.
const LIGHT_GROUND = "#FFFFFF";
const DARK_GROUND = "#161618";

/** The brand of a Theme as the frame wears it, for a Workspace name. Pure: `logoAddress` is already the cacheable address. */
export function frameBrandOf(theme: Pick<Theme, "tokens" | "slides">, name: string, logoAddress: string | null): FrameBrand | null {
  const t = theme.tokens;
  const starter = STARTER_THEME.tokens;
  const vars: Record<string, string> = {};
  if (t.accent.toUpperCase() !== starter.accent.toUpperCase()) {
    const light = readableOn(t.accent, LIGHT_GROUND);
    const dark = readableOn((followsAppearance(t) ? darkOf(t)?.colours.accent : null) ?? t.accent, DARK_GROUND);
    const pair = (l: string, d: string) => `light-dark(${l}, ${d})`;
    vars["--primary"] = vars["--sidebar-primary"] = pair(light, dark);
    vars["--primary-foreground"] = vars["--sidebar-primary-foreground"] = pair(onFill(light), onFill(dark));
    vars["--ring"] = vars["--sidebar-ring"] = pair(light, dark);
  }
  const fonts: string[] = [];
  if (t.fontBody !== starter.fontBody && fontOf(t.fontBody)) { vars["--font-sans"] = fontOf(t.fontBody)!.stack; fonts.push(...fontHrefs({ ...t, fontHeading: t.fontBody, fontFigures: t.fontBody })); }
  if (t.fontHeading !== starter.fontHeading && fontOf(t.fontHeading)) { vars["--font-heading"] = fontOf(t.fontHeading)!.stack; fonts.push(...fontHrefs({ ...t, fontBody: t.fontHeading, fontFigures: t.fontHeading })); }
  if (!logoAddress && Object.keys(vars).length === 0) return null;
  return { name, logo: logoAddress, vars, fonts: [...new Set(fonts)] };
}

/** The frame's brand for the actor's Workspace, or null where its default Theme has nothing to show. Everyone in the
 * Workspace sees it (it is the same look its emails and public pages already carry); a key or Guest too. A read that
 * fails shows no brand, never an error. */
export async function frameBrand(actor: Actor): Promise<FrameBrand | null> {
  // Read for the actor's own Workspace only, whatever the role: nothing here is more than the Workspace already shows the public.
  try {
    const [{ data: ws }, { data: themes }] = await Promise.all([
      db().from("workspaces").select("name, font_set").eq("id", actor.workspaceId).maybeSingle(),
      db().from("themes").select("id, tokens, slides, is_default").eq("workspace_id", actor.workspaceId).eq("is_default", true).limit(1),
    ]);
    const row = themes?.[0];
    const tokens = row ? cleanTokens(row.tokens) : null;
    if (!row || !tokens) return null;
    const slides = cleanSlides(row.slides);
    const name = String(ws?.name ?? "");
    const look = publicLook(actor.workspaceId, themeLook({ tokens, slides }, name));
    return frameBrandOf({ tokens: withFontSet(tokens, null, ws?.font_set), slides }, look.name, look.logo);
  } catch {
    return null;
  }
}
