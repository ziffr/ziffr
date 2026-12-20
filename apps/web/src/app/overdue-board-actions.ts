"use server";
// The Overdue board's one action (GLOSSARY: Overdue board, Prompt): thin call into the core, which checks who may ask and who still owes the value.
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { askAgain } from "@ziffr/core/overdue-board";

/** Asks again those who still owe a Metric's value for the period starting `start`: the Workflow's reminder, nothing new. Returns how many were asked. */
export async function askAgainOnBoard(metricId: number, start: string) {
  return attempt(async () => askAgain(await currentActor(), { metricId, start }));
}
