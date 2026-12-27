"use server";
// Changing many Metrics at once (spec 0138; GLOSSARY: Metric): thin wrappers over the core, which checks who may, what
// was sent and each Metric by itself. Refused in the demo there.
import { revalidatePath } from "next/cache";
import { applyChange, describeSelection, previewChange, redoChange, undoChange } from "@ziffr/core/metric-bulk";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** What the sheet shows of the ticked Metrics before anything is picked. */
export async function describeTicked(kind: string, ids: number[]) {
  return attempt(async () => describeSelection(await currentActor(), kind, ids));
}

/** "What happens", Metric by Metric; writes nothing. */
export async function previewTicked(kind: string, ids: number[], input: unknown) {
  return attempt(async () => previewChange(await currentActor(), kind, ids, input));
}

/** Changes every ticked Metric that can change. */
export async function applyTicked(kind: string, ids: number[], input: unknown) {
  return attempt(async () => {
    const r = await applyChange(await currentActor(), kind, ids, input);
    revalidatePath("/", "layout");
    return r;
  });
}

/** Undoes or redoes the person's last batch. */
export async function replayBatch(direction: "undo" | "redo", batch: number) {
  return attempt(async () => {
    const r = await (direction === "redo" ? redoChange : undoChange)(await currentActor(), batch);
    revalidatePath("/", "layout");
    return r;
  });
}
