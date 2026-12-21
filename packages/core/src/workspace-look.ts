// The Theme outside the app, read for a Workspace (GLOSSARY: Theme, Font Set; ticket #542): its default Theme's look,
// in the team default Font Set where there is one, and its name. Internal use by the senders and the public pages, which have no Actor: they pass only a workspace id that
// something already proved (a queued Delivery, a Token, a View Link), and what comes back is the small ThemeLook, never
// the Theme row. A Workspace with no Theme, or one that cannot be read, gets Ziffr's neutral look, never an error.
import { db } from "./db";
import { workspaceSettingsOf } from "./workspace-row";
import { withFontSet } from "./font-sets";
import { themeLook, type ThemeLook } from "./theme-look";
import { cleanSlides, cleanTokens } from "./theme-tokens";
import { STARTER_THEME } from "./standard-themes";
import type { Theme } from "./types";

/** The look of a Workspace's default Theme, with its name, its fonts those of the team default Font Set where one is
 * set (spec 0078). `themeId` picks another Theme of that Workspace (a dashboard's own), falling back to the default.
 * Only the headline and text fonts that are drawn leave, never the key of the Font Set. */
export async function workspaceLook(workspaceId: string, themeId?: number | null): Promise<ThemeLook> {
  const [ws, { data: themes }] = await Promise.all([
    workspaceSettingsOf(workspaceId),
    db().from("themes").select("id, tokens, slides, is_default").eq("workspace_id", workspaceId),
  ]);
  const rows = (themes ?? []) as Pick<Theme, "id" | "tokens" | "slides" | "is_default">[];
  const row = rows.find((t) => themeId != null && t.id === themeId) ?? rows.find((t) => t.is_default);
  // Checked again on the way out: whatever is stored, only valid colours, fonts and pictures leave.
  const tokens = row ? cleanTokens(row.tokens) : null;
  const theme = row && tokens ? { tokens, slides: cleanSlides(row.slides) } : STARTER_THEME;
  // None set, or a key Ziffr does not know, leaves the Theme's tokens as they are.
  return themeLook({ ...theme, tokens: withFontSet(theme.tokens, null, (ws?.font_set as string | null | undefined)) }, String(ws?.name ?? ""));
}
