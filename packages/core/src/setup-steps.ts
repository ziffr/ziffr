// The Setup Guide's steps, worked out from facts (spec 0052, spec 0067; GLOSSARY: Setup Guide, Business Function). Pure:
// facts in, steps out, so every rule is a table test. One list for every role: an Owner whose Workspace First Steps made
// also has the step for those, a Guest has none. A step is ticked only from what the person has; the only thing a click
// stores is skipping a step.
import type { WorkspaceRoleName } from "./actor";

/** The guide's steps, in order. */
export const SETUP_STEPS = ["numbers", "about", "ways", "chat"] as const;
/** One of the guide's steps. */
export type SetupStepId = (typeof SETUP_STEPS)[number];

/** What the viewer has, read by the core and never carrying values or other people's details. */
export type SetupFacts = {
  /** The viewer's Delivery Preference for Prompts begins with a way that is real here. */
  preferenceReal: boolean;
  /** The viewer received a Test Message that was sent. */
  testMessageSent: boolean;
  /** The viewer has set their Business Function (any value, "something else" included). */
  businessFunctionSet: boolean;
  /** The viewer is linked to a chat app (Slack, Teams, Telegram or WhatsApp) in this Workspace. */
  chatLinked: boolean;
  /** An Owner of a Workspace First Steps made: whether those steps are finished. Null for everyone else: they have no such step. */
  firstStepsDone: boolean | null;
};

/** One step as the viewer sees it. A skipped step is done for "finished" but is not ticked. */
export type SetupStep = { id: SetupStepId; ticked: boolean; skipped: boolean; done: boolean; next: boolean };

/** The viewer's steps, which is next, and whether they are all done (ticked or skipped). */
export type SetupSteps = { steps: SetupStep[]; next: SetupStepId | null; finished: boolean; ticked: number; total: number };

/** The steps a Workspace Role sees: Owner, Admin and Member the same list, a Guest none. Only an Owner whose Workspace
 * First Steps made has the step for those numbers (`firstStepsDone` is not null then). */
export function stepsFor(role: WorkspaceRoleName, facts?: Pick<SetupFacts, "firstStepsDone">): readonly SetupStepId[] {
  if (role === "guest") return [];
  return SETUP_STEPS.filter((id) => id !== "numbers" || (role === "owner" && facts?.firstStepsDone != null));
}

/** Whether one step is ticked, from facts alone. */
export function tickedStep(id: SetupStepId, facts: SetupFacts): boolean {
  if (id === "numbers") return facts.firstStepsDone === true;
  if (id === "about") return facts.businessFunctionSet;
  if (id === "chat") return facts.chatLinked;
  return facts.preferenceReal || facts.testMessageSent;
}

/** The steps a viewer sees, ticked from facts, and which comes next: the first neither ticked nor skipped. `skipped` is
 * the viewer's own. A role without steps is finished. */
export function setupSteps(facts: SetupFacts, role: WorkspaceRoleName, skipped: readonly string[] = []): SetupSteps {
  const steps: SetupStep[] = stepsFor(role, facts).map((id) => {
    const ticked = tickedStep(id, facts);
    const was = skipped.includes(id);
    return { id, ticked, skipped: was, done: ticked || was, next: false };
  });
  const first = steps.find((s) => !s.done);
  if (first) first.next = true;
  return { steps, next: first?.id ?? null, finished: steps.every((s) => s.done), ticked: steps.filter((s) => s.ticked).length, total: steps.length };
}
