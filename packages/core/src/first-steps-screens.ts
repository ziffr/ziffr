// First Steps' screens, answers and fixed lists (spec 0067; GLOSSARY: First Steps). Pure, so the screens in the browser
// and the checks on the server name the same things. Nothing here reads or writes; first-steps.ts checks the answers.
import type { Polarity } from "./types";

/** The page's path. */
export const FIRST_STEPS_PATH = "/first-steps";

/** The screens, by the name `?step=` takes. */
export const FIRST_STEPS_SCREENS = ["workspace", "sets", "set", "first", "own", "value", "sender", "done"] as const;
/** One screen. */
export type FirstStepsScreen = (typeof FIRST_STEPS_SCREENS)[number];

/** The four steps the page lists, in order, one of them open (spec 0093). */
export const FIRST_STEPS_STEPS = ["Your Workspace", "Your first number", "Send its first value", "Who sends it from now on"] as const;

/** Which step a screen is shown in (an index into the steps); null for the finished state, which lists none. */
export function stepOf(screen: FirstStepsScreen): 0 | 1 | 2 | 3 | null {
  if (screen === "workspace") return 0;
  if (screen === "value") return 2;
  if (screen === "sender") return 3;
  return screen === "done" ? null : 1;
}

/** What someone who uses Ziffr alone might track. No longer asked in First Steps; the Marketplace still sorts Packs by it. */
export const TOPICS = ["health", "money", "habits", "club", "other"] as const;
/** One topic. */
export type Topic = (typeof TOPICS)[number];

/** The most characters a Workspace's name takes in the field. */
export const FIRST_STEPS_NAME_FIELD = 60;

/** The units "Define your metric" offers. */
export const OWN_UNITS = ["number", "money", "percent", "hours"] as const;
/** One unit. */
export type OwnUnit = (typeof OWN_UNITS)[number];
/** The words for each unit. */
export const OWN_UNIT_LABEL: Record<OwnUnit, string> = { number: "Number", money: "Money", percent: "Percent", hours: "Hours" };

/** How often "Define your metric" lets a value be due. */
export const OWN_PERIODS = ["day", "week", "month"] as const;
/** One of them. */
export type OwnPeriod = (typeof OWN_PERIODS)[number];

/** How often First Steps offers a suggestion the Metric Catalog has monthly. The first is chosen already: asked weekly,
 * the next request comes soon after the first value, within a trial too. */
export const SUGGESTED_PERIODS = ["week", "month"] as const;
/** One of them. */
export type SuggestedPeriod = (typeof SUGGESTED_PERIODS)[number];

/** The Polarities "Define your metric" offers, the suggested one first. Closer to target is left out: a first Metric has
 * no target. */
export const OWN_POLARITIES = ["higher", "lower"] as const satisfies readonly Polarity[];
/** One of them. */
export type OwnPolarity = (typeof OWN_POLARITIES)[number];
/** The words for each. */
export const OWN_POLARITY_LABEL: Record<OwnPolarity, string> = { higher: "Higher", lower: "Lower" };

/** The most characters a first Metric's name takes. */
export const FIRST_METRIC_NAME_FIELD = 80;

/** What adding the first Metric says: an entry of the Metric Catalog, or a Metric of one's own. */
export type FirstMetricPick = { catalogId: number; period?: SuggestedPeriod } | { name: string; unit: OwnUnit; period: OwnPeriod; polarity: OwnPolarity };

/** Everything the Workspace screen asks. Null means skipped or not read. */
export type FirstStepsAnswers = {
  name: string;
  country: string | null;
  currency: string | null;
  timeZone: string | null;
  /** 0 Sunday, 1 Monday. */
  weekStart: 0 | 1 | null;
};

/** Nothing answered yet. */
export const NO_ANSWERS: FirstStepsAnswers = { name: "", country: null, currency: null, timeZone: null, weekStart: null };

/** Where the Owner of a made Workspace resumes, worked out from what the Workspace has: "start" is the first number. */
export type FirstStepsResume = "start" | "value" | "sender" | "finished";

/** The screen to show for what `?step=` asks. Before the Workspace exists only its own screen opens; once it exists every
 * screen does. `?step=who`, the question First Steps no longer asks, opens the Workspace screen. */
export function screenFor(asked: string | null, resume: FirstStepsResume | null): FirstStepsScreen {
  if (resume === null || asked === "who") return "workspace";
  if ((FIRST_STEPS_SCREENS as readonly string[]).includes(asked ?? "")) return asked as FirstStepsScreen;
  return resume === "start" ? "first" : resume === "finished" ? "done" : resume;
}

/** The screen before one that was opened or reloaded directly, where the browser has no step to go back to. */
export function screenBefore(screen: FirstStepsScreen): FirstStepsScreen {
  if (screen === "set") return "sets";
  if (screen === "sets" || screen === "own" || screen === "value") return "first";
  if (screen === "sender") return "value";
  if (screen === "done") return "sender";
  return "workspace";
}
