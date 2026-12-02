// First Steps' screens, answers and fixed lists (spec 0067; GLOSSARY: First Steps). Pure, so the screens in the browser
// and the checks on the server name the same things. Nothing here reads or writes; first-steps.ts checks the answers.
import type { Polarity } from "./types";

/** The page's path. */
export const FIRST_STEPS_PATH = "/first-steps";

/** The screens, by the name `?step=` takes. */
export const FIRST_STEPS_SCREENS = ["who", "workspace", "sets", "set", "first", "own", "value", "sender", "done"] as const;
/** One screen. */
export type FirstStepsScreen = (typeof FIRST_STEPS_SCREENS)[number];

/** The two chapters, in order. They are listed beside a screen; no "Step n of m" counts through them, because the set-up
 * after a set has a count of its own and the two must not contradict each other. */
export const FIRST_STEPS_CHAPTERS = ["Your Workspace", "Your numbers"] as const;

/** Which chapter a screen belongs to (an index into the chapters). */
export function chapterOf(screen: FirstStepsScreen): 0 | 1 {
  return screen === "who" || screen === "workspace" ? 0 : 1;
}

/** Who will use the Workspace: a team or business, or one person alone ("Just me"). */
export const USED_BY = ["team", "me"] as const;
/** One of the two. */
export type UsedBy = (typeof USED_BY)[number];
/** The words for each. */
export const USED_BY_LABEL: Record<UsedBy, string> = { team: "My team or business", me: "Just me" };

/** What someone who uses Ziffr alone might track. No longer asked in First Steps; the Marketplace still sorts Packs by it. */
export const TOPICS = ["health", "money", "habits", "club", "other"] as const;
/** One topic. */
export type Topic = (typeof TOPICS)[number];

/** Whether ready-made sets are offered: to a team. Ziffr has no Pack of its own for private use yet. */
export function offersSets(who: UsedBy | null): boolean {
  return who !== "me";
}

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

/** Everything the question and the Workspace screen ask. Null means skipped or not read. */
export type FirstStepsAnswers = {
  who: UsedBy | null;
  name: string;
  country: string | null;
  currency: string | null;
  timeZone: string | null;
  /** 0 Sunday, 1 Monday. */
  weekStart: 0 | 1 | null;
};

/** Nothing answered yet. */
export const NO_ANSWERS: FirstStepsAnswers = { who: null, name: "", country: null, currency: null, timeZone: null, weekStart: null };

/** The question screens and the Workspace screen for an answer to the first question, in order. */
export function questionScreens(who: UsedBy | null): FirstStepsScreen[] {
  return who === null ? ["who"] : ["who", "workspace"];
}

/** Where the Owner of a made Workspace resumes, worked out from what the Workspace has: "start" is the choice of a set
 * (or a first Metric where no set is offered). */
export type FirstStepsResume = "start" | "value" | "sender" | "finished";

// The sets: nothing of these is for someone who is offered no set.
const SET_SCREENS: readonly FirstStepsScreen[] = ["sets", "set"];

/** The screen to show for what `?step=` asks. Before the Workspace exists only the two questions open (anything else is
 * the first screen, or the Workspace screen once the first question is answered). Once it exists both open again
 * (Start over) and so does every later screen. Where no ready-made set is offered, whatever would show the sets shows the
 * first Metric instead. */
export function screenFor(asked: string | null, who: UsedBy | null, resume: FirstStepsResume | null, sets: boolean = offersSets(who)): FirstStepsScreen {
  const screen = screenAsked(asked, who, resume);
  return !sets && SET_SCREENS.includes(screen) ? "first" : screen;
}

function screenAsked(asked: string | null, who: UsedBy | null, resume: FirstStepsResume | null): FirstStepsScreen {
  const screen = (FIRST_STEPS_SCREENS as readonly string[]).includes(asked ?? "") ? (asked as FirstStepsScreen) : null;
  const resumed: FirstStepsScreen = resume === null || resume === "finished" ? "who" : resume === "start" ? "sets" : resume;
  if (!screen) return resumed;
  if (questionScreens(who).includes(screen)) return screen;
  if (resume !== null) return chapterOf(screen) === 1 ? screen : resumed;
  return who !== null && chapterOf(screen) === 1 ? "workspace" : "who";
}

/** The screen before one that was opened or reloaded directly, where the browser has no step to go back to. */
export function screenBefore(screen: FirstStepsScreen, who: UsedBy | null, sets: boolean): FirstStepsScreen {
  // A set's list is the screen before it.
  if (screen === "set") return "sets";
  const questions = questionScreens(who);
  const at = questions.indexOf(screen);
  if (at > 0) return questions[at - 1];
  if (screen === "sets" || (screen === "first" && !sets)) return "workspace";
  if (screen === "own") return "first";
  if (screen === "sender") return "value";
  if (screen === "done") return "sender";
  return sets ? "sets" : "first";
}
