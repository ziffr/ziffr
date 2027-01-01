// Which questions of the Method picker are locked for this person (GLOSSARY: Analysis, Method, plan, Feature Access; spec 0116, "The
// picker"): none with `analyses_paid`, the twelve further ones with only `analyses_basic`, all sixteen with neither. Decided here on the server,
// with the same rule the run uses (assertAnalysisAllowed), never from anything a browser sends. The screen only shows what this says.
import type { Actor } from "./actor";
import { AnalysisNotIncluded, EVERYDAY_ANALYSES, PAID_ANALYSES, assertAnalysisAllowed } from "./analyses-gate";

/** The ids of the questions this person's plan does not include. */
export async function lockedAnalyses(actor: Actor): Promise<ReadonlySet<string>> {
  const allowed = async (id: string) => assertAnalysisAllowed(actor, id).then(() => true, (e) => { if (e instanceof AnalysisNotIncluded) return false; throw e; });
  if (await allowed(PAID_ANALYSES[0])) return new Set();
  return new Set((await allowed(EVERYDAY_ANALYSES[0])) ? PAID_ANALYSES : [...EVERYDAY_ANALYSES, ...PAID_ANALYSES]);
}

/** What a person with a locked question is shown instead of "run": the way to the Plan page for an Owner or Admin (who may open it),
 * a calm line for everyone else to ask an Owner. Role only; nothing about the plan or who pays goes to the browser. */
export function planHelpFor(actor: Pick<Actor, "role" | "key">): "link" | "ask" {
  return !actor.key && (actor.role === "owner" || actor.role === "admin") ? "link" : "ask";
}
