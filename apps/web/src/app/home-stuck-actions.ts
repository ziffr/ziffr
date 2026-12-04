"use server";
// Home's Stuck with others (spec 0080, ticket #1678; GLOSSARY: Home, Metric Owner, Prompt): a thin call into the core's
// `askAgain`. The browser sends a Metric id and a person id, as untrusted; the core checks their shape and that the pair is
// one this person is shown now, then sends through the usual way with the usual limits and the ten minutes' rest. Refused in the demo.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { askAgain as coreAskAgain, type AskAgainResult } from "@ziffr/core/home-stuck";

/** Asks the person again for a late value of a Metric the actor owns. */
export async function askAgain(metricId: number, submitterId: string) {
  return attempt(async (): Promise<AskAgainResult> => {
    const r = await coreAskAgain(await currentActor(), metricId, submitterId);
    revalidatePath("/");
    return r;
  });
}
