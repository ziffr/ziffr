// The allowances of an Organisation that is not paying, on a hosted Installation (GLOSSARY: Workspace Allowance, People Allowance,
// Guest Allowance, Organisation). The numbers are Installation Settings, never code: unset is no limit. They are the last word only: a grant Ziffr
// Cloud pushed (an override or a plan) wins, and an Organisation with a paid plan never gets them. A self-hosted Installation
// and the implicit Organisation (the demo's) never get them either. Only numbers and two flags are read here: no content.
import { db } from "./db";
import { installationIsHosted } from "./organisations";
import { settingsInEffectStrict } from "./settings-in-effect";

/** The three settings that hold the numbers. */
export type FreeAllowanceSetting = "ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE" | "ZIFFR_DEFAULT_PEOPLE_ALLOWANCE" | "ZIFFR_DEFAULT_GUEST_ALLOWANCE";

/** Why a typed value is not an allowance, in the settings page's words, or null when it is one. At least 1: an Organisation
 * holds a Workspace and its Owner. */
export const freeAllowanceProblem = (value: string): string | null =>
  /^\d{1,9}$/.test(value.trim()) && Number(value.trim()) >= 1 ? null : "Write a whole number from 1, or leave it empty for no limit.";

/** The Installation's allowance for this Organisation when nothing was granted to it, or null for no limit. Settings that
 * cannot be read throw, so nothing is added on a guess. */
export async function freeAllowance(organisationId: string, setting: FreeAllowanceSetting): Promise<number | null> {
  if (!(await installationIsHosted())) return null;
  const { data, error } = await db().from("organisations").select("implicit, paid_plan").eq("id", organisationId).maybeSingle();
  if (error) throw new Error("The Organisation could not be read.");
  if (!data || data.implicit || data.paid_plan) return null;
  return freeDefault(setting);
}

/** The number a setting holds, whoever it is for, or null for none: for a hosted Installation's Organisation that does
 * not exist yet. Settings that cannot be read throw. */
export async function freeDefault(setting: FreeAllowanceSetting): Promise<number | null> {
  const raw = (await settingsInEffectStrict())[setting]?.trim();
  if (!raw) return null;
  if (freeAllowanceProblem(raw)) {
    console.error(`${setting} cannot be read: write a whole number from 1. Until then it limits nothing.`);
    return null;
  }
  return Number(raw);
}
