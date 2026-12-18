// The Installation-wide off switch of Ask Ziffr (GLOSSARY: Ask Ziffr, Installation Settings; spec 0119, "Caps, kill switch and errors"):
// the operator's setting ZIFFR_ASK_ZIFFR. On unless it says "false", so an Installation that never heard of it keeps working.
import { settingsInEffectFresh } from "./settings-in-effect";

/** The setting as the page saves it: only "false" switches Ask Ziffr off for every Workspace. */
export const ASK_ZIFFR_SETTING = "ZIFFR_ASK_ZIFFR";

/** Whether these settings leave Ask Ziffr on. Pure, so the settings page and tests can ask it. */
export const askZiffrChosenOn = (settings: Record<string, string | undefined>): boolean => settings[ASK_ZIFFR_SETTING]?.trim().toLowerCase() !== "false";

/** Whether this Installation allows Ask Ziffr now (read fresh, so a saved switch counts at once). An unreadable setting leaves it on:
 * the Workspace's own switch, key and limits still apply, and a failed read must not silence every chat. */
export async function askZiffrInstallationOn(): Promise<boolean> {
  return askZiffrChosenOn(await settingsInEffectFresh().catch(() => ({})));
}
