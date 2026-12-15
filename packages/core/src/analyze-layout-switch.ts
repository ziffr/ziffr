// The Analyze screen's layout switch (GLOSSARY: Analyze, Installation Settings; ticket #3180). The new Analyze layout (the answer that looks
// like the widget it becomes, remove with Undo, the sentence at the bottom and the timeline) is shipped dark: the Installation Setting
// ZIFFR_ANALYZE_LAYOUT chooses it, and without it every Installation shows the Analyze screen of v0.37.0. This file is the one place that says which.
import { settingsInEffectFresh } from "./settings-in-effect";

/** The setting's value as the page saves it: "new" shows the new layout; anything else, and nothing, the layout of v0.37.0. */
export const ANALYZE_LAYOUT_SETTING = "ZIFFR_ANALYZE_LAYOUT";

/** Whether these settings choose the new Analyze layout. Pure, so the settings page and tests can ask it. Off unless the value is "new". */
export const newAnalyzeLayoutChosen = (settings: Record<string, string | undefined>): boolean => settings[ANALYZE_LAYOUT_SETTING]?.trim().toLowerCase() === "new";

/** Whether this Installation shows the new Analyze layout now (read fresh, so a saved change counts at once). Server only. */
export async function newAnalyzeLayoutOn(): Promise<boolean> {
  return newAnalyzeLayoutChosen(await settingsInEffectFresh());
}
