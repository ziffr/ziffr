"use server";
// Home's rows (spec 0080, ticket #1672; GLOSSARY: Home, Approval, Token): thin calls into the core's `home-waiting`. The
// browser sends only slugs, a period's first day and the text typed, or an Approval's number; the core checks each against
// what the person is asked for. Approving itself is the existing `approveValue` of workflow-actions.ts.
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { inDemoVisit } from "@/lib/demo-visit-action";
import { demoTextForVisit } from "@ziffr/core/demo-text";
import { attemptAsVisitor } from "@/lib/demo-write";
import * as questions from "@ziffr/core/questions";
import { approvalToConfirm, giveAll, giveAllFields } from "@ziffr/core/home-waiting";

/** A Question or Task answered on its row on Home (spec 0080, ticket #1677): "reply" posts the words in the Thread, "done"
 * marks the person's own Task done (the words, when there are any, are its note) and "close" closes an answered Question the
 * person asked. All three are the core's existing operations (questions.ts), which check who is on the Thread, whose Task it
 * is and which purposes may not be settled by hand; a refusal comes back as words for the row. */
export async function answerOnHome(actionId: number, how: "reply" | "done" | "close", body?: string) {
  return attemptAsVisitor("home-waiting-actions:answerOnHome", async () => {
    const actor = await currentActor();
    const id = Number(actionId);
    const words = String(body ?? "").slice(0, 5000);
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error("That item could not be found.");
    if (how === "reply") {
      if (!words.trim()) throw new Error("Write your reply first.");
      await questions.reply(actor, id, words, null);
    } else if (how === "done") await questions.markTaskDone(actor, id, undefined, words || undefined);
    else if (how === "close") await questions.setActionStatus(actor, id, "closed");
    else throw new Error("That could not be done.");
    return true;
  });
}

/** What an Approval is about, to read before approving it on its row. */
export async function approvalAbout(actionId: number) {
  return attempt(async () => approvalToConfirm(await currentActor(), actionId));
}

/** The fields of the combined form of a row's numbers. */
export async function giveAllForm(numbers: { slug: string; period: string }[]) {
  return attempt(async () => giveAllFields(await currentActor(), numbers));
}

/** Sends the numbers typed into a row's combined form, each as the number's own form link takes it. */
export async function giveAllValues(entries: { slug: string; period: string; value: string }[]) {
  return attempt(() => inDemoVisit("home-waiting-actions:giveAllValues", async (visiting) => {
    // A visitor's texts go through the text rules first (spec 0051).
    // Capped before any text is mapped; the core's cap says the same words.
    if (Array.isArray(entries) && entries.length > 50) throw new Error("Those numbers could not be read.");
    const clean = Array.isArray(entries) ? entries.map((e) => ({ slug: String(e?.slug ?? ""), period: String(e?.period ?? ""), value: demoTextForVisit(visiting, String(e?.value ?? ""), "name") })) : entries;
    const rows = await giveAll(await currentActor(), clean);
    // No revalidation here: it would re-render Home at once and the row, with its answer and Undo, would leave while the
    // person reads it. The row's client refreshes Home once the Undo window is over (row-actions.tsx); nothing is cached
    // on the server between requests, so that refresh shows the new state.
    return rows;
  }));
}
