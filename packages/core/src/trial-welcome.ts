// What the welcome page of First Steps says about a trial (GLOSSARY: First Steps, Trial Workspace, Trial Limit): the
// Installation's own numbers and what becomes of a trial at its end. Nothing about any person or Workspace.
import { daysSetting } from "./installation-days";
import { legalLinks } from "./legal-links";
import { tipsByDefaultForTrials } from "./tips-list";
import { settingsInEffect } from "./settings-in-effect";
import { trialLimitsInEffect } from "./trial-limits-in-effect";
import { trialSettingsInEffect, trialThen } from "./trials";

/** A new trial in numbers. `keeps`: at its end it becomes an ordinary Workspace; else it is deleted after `graceDays`. `tips`: present where Tips are on by
 * default in trials, with the Privacy notice to link on hosted Ziffr. */
export type TrialWelcome = { days: number; metrics: number; people: number; messagesPerDay: number; releaseRecipients: number; graceDays: number; keeps: boolean; tips?: { privacy: string | null } };

/** The trial as set now, or null where there are no trials or their settings cannot be read. Whether this person's
 * next Workspace is a trial at all is newWorkspaceOffer's to say; ask this only when it is. */
export async function trialWelcome(): Promise<TrialWelcome | null> {
  try {
    const offered = await trialSettingsInEffect();
    if (!offered) return null;
    const [limits, settings] = await Promise.all([trialLimitsInEffect(), settingsInEffect()]);
    return {
      days: offered.days, metrics: limits.metrics, people: limits.people, messagesPerDay: limits.messagesPerDay, releaseRecipients: limits.releaseRecipients,
      graceDays: daysSetting("ZIFFR_TRIAL_GRACE_DAYS", settings), keeps: trialThen(settings) === "keep",
      ...(tipsByDefaultForTrials(settings) ? { tips: { privacy: legalLinks()?.privacy ?? null } } : {}),
    };
  } catch {
    // The page still welcomes; making the Workspace says what is wrong with the settings.
    return null;
  }
}
