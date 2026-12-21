// The Workspace's own look in Ziffr's frame (GLOSSARY: Theme, Workspace; spec 0098 decision 18, ticket #2396): what of the
// Workspace's default Theme (now part of the App Look, GLOSSARY: App Look) the app's sidebar, top bar, buttons and focus rings wear, and its logo as an address. Only the
// accent, the two fonts and the logo go to the browser (AGENTS.md rule 3), never the Theme row. A Theme that is still
// Ziffr's starter changes nothing, so a Workspace that never chose a look keeps the app as it is. Every colour is held to
// 4.5 : 1 on the frame's own ground, light and dark, so a brand colour that is too pale to read is shown as a readable
// shade of itself. Server only.
import { db } from "./db";
import { workspaceSettingsOf } from "./workspace-row";
import type { Actor } from "./actor";
import { publicLook } from "./brand-logo";
import { withFontSet } from "./font-sets";
import { onFill, readableOn, themeLook } from "./theme-look";
import { cleanSlides, cleanTokens } from "./theme-tokens";
import { darkOf, followsAppearance } from "./theme-dark";
import { STARTER_THEME } from "./standard-themes";
import { fontOf } from "./themes";
import { appLookVars, type AppLook } from "./app-look";
import { appLookFor, myAppLookChoice } from "./app-look-choice";
import type { Theme } from "./types";

/** What the frame wears for a Workspace: custom properties to set on the page, the font stylesheets they need, the logo
 * address (or null) and the Workspace's name for the logo's text. */
export type FrameBrand = { name: string; logo: string | null; vars: Record<string, string>; fonts: string[] };

// The frame's own grounds (design tokens: the page background in light and in dark) that a colour must read on.
const LIGHT_GROUND = "#FFFFFF";
const DARK_GROUND = "#161618";

/** The brand of a Theme as the frame wears it, for a Workspace name. Pure: `logoAddress` is already the cacheable address. */
export function frameBrandOf(theme: Pick<Theme, "tokens" | "slides">, name: string, logoAddress: string | null, appLook?: AppLook | null, ziffrLook = false): FrameBrand | null {
  const t = theme.tokens;
  const starter = STARTER_THEME.tokens;
  // The Theme's accent and fonts as a sparse App Look (spec 0121), written out by the one emitter for App Looks, so a
  // Workspace that never set an App Look of its own wears exactly what its Theme gave it before.
  const look: AppLook = { light: {}, dark: {} };
  if (t.accent.toUpperCase() !== starter.accent.toUpperCase()) {
    const light = readableOn(t.accent, LIGHT_GROUND);
    const dark = readableOn((followsAppearance(t) ? darkOf(t)?.colours.accent : null) ?? t.accent, DARK_GROUND);
    for (const n of ["primary", "sidebar-primary"]) { look.light[`--color-${n}`] = light; look.dark[`--color-${n}`] = dark; }
    for (const n of ["primary-foreground", "sidebar-primary-foreground"]) { look.light[`--color-${n}`] = onFill(light); look.dark[`--color-${n}`] = onFill(dark); }
    for (const n of ["ring", "sidebar-ring"]) { look.light[`--color-${n}`] = light; look.dark[`--color-${n}`] = dark; }
  }
  if (t.fontBody !== starter.fontBody && fontOf(t.fontBody)) look.light["--font-sans"] = t.fontBody;
  if (t.fontHeading !== starter.fontHeading && fontOf(t.fontHeading)) look.light["--font-heading"] = t.fontHeading;
  // A person who chose Ziffr's own look wears no colours or fonts of the Workspace; one whose Workspace has an App Look wears
  // that instead of what the Theme gave (an App Look passed `validateAppLook`: appLookVars writes out only checked forms).
  const { vars, fonts } = ziffrLook ? { vars: {}, fonts: [] } : appLookVars(appLook ?? look);
  if (!logoAddress && Object.keys(vars).length === 0) return null;
  return { name, logo: logoAddress, vars, fonts };
}

/** The frame's brand for the actor's Workspace, or null where its default Theme has nothing to show. Everyone in the
 * Workspace sees it (it is the same look its emails and public pages already carry); a key or Guest too. A read that
 * fails shows no brand, never an error. */
export async function frameBrand(actor: Actor): Promise<FrameBrand | null> {
  // Read for the actor's own Workspace only, whatever the role: nothing here is more than the Workspace already shows the public.
  try {
    const [ws, { data: themes }] = await Promise.all([
      workspaceSettingsOf(actor.workspaceId),
      db().from("themes").select("id, tokens, slides, is_default").eq("workspace_id", actor.workspaceId).eq("is_default", true).limit(1),
    ]);
    const row = themes?.[0];
    const tokens = row ? cleanTokens(row.tokens) : null;
    if (!row || !tokens) return null;
    const slides = cleanSlides(row.slides);
    const name = String(ws?.name ?? "");
    const look = publicLook(actor.workspaceId, themeLook({ tokens, slides }, name));
    // The person's choice between the Workspace's App Look and Ziffr's own (GLOSSARY: App Look); read validated.
    const choice = actor.key ? "workspace" : await myAppLookChoice(actor);
    const appLook = await appLookFor(actor, choice);
    return frameBrandOf({ tokens: withFontSet(tokens, null, ws?.font_set as string | null | undefined), slides }, look.name, look.logo, appLook, choice === "ziffr");
  } catch {
    return null;
  }
}
