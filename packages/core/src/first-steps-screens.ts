// First Steps' screens, answers and fixed lists (spec 0067; GLOSSARY: First Steps). Pure, so the screens in the browser
// and the checks on the server name the same things. Nothing here reads or writes; first-steps.ts checks the answers.
import type { Polarity } from "./types";

/** The page's path. */
export const FIRST_STEPS_PATH = "/first-steps";

/** The screens, by the name `?step=` takes. */
export const FIRST_STEPS_SCREENS = ["plan", "about", "workspace", "sets", "set", "first", "own", "value", "sender", "dashboard", "done", "finish"] as const;
/** One screen. */
export type FirstStepsScreen = (typeof FIRST_STEPS_SCREENS)[number];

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
export type FirstStepsResume = "start" | "dashboard" | "finished";

/** The screen to show for what `?step=` asks. Before the Workspace exists only the plan, About you and the Workspace
 * screen open, the plan first; once it exists every screen does. `?step=who`, the question First Steps no longer asks,
 * opens the Workspace screen. */
export function screenFor(asked: string | null, resume: FirstStepsResume | null): FirstStepsScreen {
  if (asked === "who") return "workspace";
  if (resume === null) return asked === "about" || asked === "workspace" ? asked : "plan";
  if ((FIRST_STEPS_SCREENS as readonly string[]).includes(asked ?? "")) return asked as FirstStepsScreen;
  return resume === "start" ? "first" : resume === "finished" ? "done" : resume;
}

/** The screen before one that was opened or reloaded directly, where the browser has no step to go back to. */
export function screenBefore(screen: FirstStepsScreen): FirstStepsScreen {
  if (screen === "set") return "sets";
  if (screen === "sets" || screen === "own" || screen === "value" || screen === "dashboard") return "first";
  if (screen === "sender") return "value";
  if (screen === "done") return "sender";
  if (screen === "finish") return "done";
  return screen === "workspace" ? "about" : screen === "about" || screen === "plan" ? "plan" : "workspace";
}

/** The four chapters of First Steps, in order (spec 0151). */
export const FIRST_STEPS_CHAPTERS = ["About you", "Your Workspace", "Your first Metric", "Your first Dashboard"] as const;

/** The chapter a screen belongs to (0 to 3), or null for the plan screen before the first and the last screen after them. Part 2 of spec 0151 replaces
 * the screens of the last two chapters; this is where they are placed. */
export function chapterOf(screen: FirstStepsScreen): number | null {
  if (screen === "plan" || screen === "finish") return null;
  if (screen === "about") return 0;
  if (screen === "workspace") return 1;
  return screen === "done" || screen === "dashboard" ? 3 : 2;
}

/** A person's name as sign-in stored it, or "" where it is only their email address's first part or a placeholder. */
export function usableName(name: string | null | undefined, email?: string | null): string {
  const clean = String(name ?? "").trim();
  if (!clean || clean.toLowerCase() === "new person") return "";
  // Sign-in fills an unnamed person with the mailbox as written, so a name in other letters ("Sara" for sara@) is theirs.
  return email && clean === email.split("@")[0]!.trim() ? "" : clean;
}

/** The first name to greet someone by, or "" when there is none to use. */
export function firstName(name: string | null | undefined): string {
  return String(name ?? "").trim().split(/\s+/)[0] ?? "";
}

/** The pages the last screen's button may open, by what its address says. */
const FINISH_TO: Record<string, string> = { home: "/", metrics: "/metrics", team: "/team", connectors: "/connectors" };

/** Where the last screen's button goes for `?to=`: one of the pages above or a Dashboard by its number, else Home. The
 * address comes from the browser and is untrusted, so it is never used as a path. */
export function finishPath(to: string | null | undefined): string {
  if (to && Object.hasOwn(FINISH_TO, to)) return FINISH_TO[to]!;
  return /^[1-9]\d{0,14}$/.test(to ?? "") ? `/dashboards/${to}` : "/";
}

/** The `?to=` of a page First Steps is left for, which the last screen comes before; null for a page that is not the end
 * of First Steps (a set-up that returns, or First Steps itself). */
export function finishTo(url: string): string | null {
  const board = /^\/dashboards\/([1-9]\d{0,14})$/.exec(url);
  return board ? board[1]! : Object.keys(FINISH_TO).find((k) => FINISH_TO[k] === url) ?? null;
}

/** The last screen's address. */
export const finishUrl = (to: string) => `${FIRST_STEPS_PATH}?step=finish&to=${to}`;
