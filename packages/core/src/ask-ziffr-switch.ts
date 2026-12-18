// The Installation-wide off switch of Ask Ziffr (GLOSSARY: Ask Ziffr, Installation Settings; spec 0119, "Caps, kill switch and errors"):
// the operator's setting ZIFFR_ASK_ZIFFR. On unless it says "false", so an Installation that never heard of it keeps working.
import { settingsInEffectFresh } from "./settings-in-effect";

/** The setting as the page saves it: only "false" switches Ask Ziffr off for every Workspace. */
export const ASK_SWITCH_NAME = "ZIFFR_ASK_ZIFFR";

/** Whether these settings leave Ask Ziffr on. Pure, so the settings page and tests can ask it. */
export const askZiffrChosenOn = (settings: Record<string, string | undefined>): boolean => settings[ASK_SWITCH_NAME]?.trim().toLowerCase() !== "false";

/** Whether this Installation allows Ask Ziffr now (read fresh, so a saved switch counts at once). An unreadable saved setting falls back to the
 * server's own environment, so an operator's `false` there always holds; with neither set it stays on. */
export async function askZiffrInstallationOn(): Promise<boolean> {
  return askZiffrChosenOn(await settingsInEffectFresh().catch(() => process.env));
}
