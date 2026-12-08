"use server";
// Hand over approval (spec 0094; GLOSSARY: Approval): thin calls into the core (@ziffr/core/approval-hand-over), which
// decides who may move a waiting Approval and who may take it.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import * as handOver from "@ziffr/core/approval-hand-over";
import { Refused } from "@ziffr/core/actor";

const task = (id: unknown): number => {
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) throw new Refused("This approval is not waiting any more.");
  return id;
};

/** Who the waiting Approval may go to: ids and names only, and only for a person who may move it. */
export async function approvalTakers(actionId: number) {
  return attempt(async () => handOver.approvalTakers(await currentActor(), task(actionId)));
}

/** Hands the waiting Approval to the chosen person. */
export async function handOverApproval(actionId: number, toId: string) {
  return attempt(async () => {
    const id = task(actionId);
    if (typeof toId !== "string" || !toId || toId.length > 64) throw new Refused("Choose who approves instead.");
    await handOver.handOverApproval(await currentActor(), id, toId);
    revalidatePath("/", "layout");
  });
}
