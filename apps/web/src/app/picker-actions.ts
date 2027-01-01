"use server";
// The method picker on the Analysis Canvas (GLOSSARY: Analysis Canvas, Method; spec 0041, ticket 16): thin calls into the core, which
// works only on Metrics the acting person sees and reads what the browser sends with its limits. Nothing here reads the database.
import { currentActor } from "@/lib/viewer";
import { exampleFor, listPicker, questionsFor, runPicker } from "@ziffr/core/analysis-picker";
import { rememberAnswer } from "@ziffr/core/earlier-answers";
import { getCanvasData } from "@/lib/access";
import { isDemo } from "@/lib/auth";
import { askStanding, standingEntryState } from "@ziffr/ee-peer-standing";

/** The list of Methods, fitted to the Metrics on the canvas that the person sees; the Slots that ask which Metric to explain start on `explains`. */
export async function pickerList(canvasIds: number[], explains?: number | null) {
  return listPicker(await currentActor(), canvasIds, explains);
}

/** Runs the Method the person picked, with the Metrics and settings they chose, through the Takeaway layer. */
export async function pickerRun(request: unknown) {
  return runPicker(await currentActor(), request);
}

/** The question answered on Sample Data, for "See an example"; reads no Metric and saves nothing. */
export async function pickerExample(entry: unknown, span: unknown) {
  return exampleFor(await currentActor(), entry, span);
}

/** "Where does each stand?" of the Metrics picked, in a period (peer standing, spec 0097): the gate, the visibility and the Approval rule are the core's and the feature's, not the screen's. */
export async function standingRun(request: unknown) {
  return askStanding(await currentActor(), request);
}

/** How many peers this Workspace may use, and whether the number picked is over it, with the reason in words. */
export async function standingState(picked: number) {
  return standingEntryState(await currentActor(), picked);
}

/** The questions the picked numbers can be asked: only those that fit and the plan includes (spec 0153); the core decides. */
export async function analyzeQuestions(picked: number[], others: number[]) {
  return questionsFor(await currentActor(), picked, others);
}

/** The values of the numbers picked, of those the person sees, for the hint under an input and for one of the Workspace's own recipes. */
export async function analyzeData(ids: number[]) {
  const safe = Array.isArray(ids) ? ids.filter((i) => Number.isSafeInteger(i) && i > 0).slice(0, 13) : [];
  return getCanvasData((await currentActor()).personId, safe);
}

/** Keeps a question the person asked (never its answer); the core checks it (spec 0153). The demo keeps it in the page only. */
export async function analyzeRemember(request: unknown) {
  if (await isDemo()) return;
  await rememberAnswer(await currentActor(), request);
}
