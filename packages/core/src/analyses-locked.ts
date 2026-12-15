// Which questions of the Method picker are locked for this person (GLOSSARY: Analysis, Method, plan, Feature Access; spec 0116, "The
// picker"): the twelve paid ones when the Workspace's plan lacks `analyses_paid`, none otherwise. Decided here on the server, with the same
// rule the run uses (assertAnalysisAllowed), never from anything a browser sends. The screen only shows what this says.
import type { Actor } from "./actor";
import { AnalysisNotIncluded, PAID_ANALYSES, assertAnalysisAllowed } from "./analyses-gate";

/** The ids of the questions this person's plan does not include: all twelve paid ones, or none. */
export async function lockedAnalyses(actor: Actor): Promise<ReadonlySet<string>> {
  try {
    await assertAnalysisAllowed(actor, PAID_ANALYSES[0]);
    return new Set();
  } catch (e) {
    if (e instanceof AnalysisNotIncluded) return new Set(PAID_ANALYSES);
    throw e;
  }
}

/** What a person with a locked question is shown instead of "run": the way to the Plan page for an Owner or Admin (who may open it),
 * a calm line for everyone else to ask an Owner. Role only; nothing about the plan or who pays goes to the browser. */
export function planHelpFor(actor: Pick<Actor, "role" | "key">): "link" | "ask" {
  return !actor.key && (actor.role === "owner" || actor.role === "admin") ? "link" : "ask";
}
