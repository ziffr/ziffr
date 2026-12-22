"use server";
// Hierarchies (spec 0131; GLOSSARY: Hierarchy, Hierarchy Item): thin calls into ee/hierarchies, which decides for the
// signed-in Owner or Admin and checks every input. The tree file's text is held for the request only, never stored.
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";
import { addItem, createHierarchy, endItem, moveItem, previewHierarchy, type TreeInput } from "@ziffr/ee-hierarchies";

/** What the file would make, without making anything. */
export async function previewTree(input: TreeInput) {
  return attempt(async () => previewHierarchy(await currentActor(), input));
}

/** Makes the previewed Hierarchy. */
export async function createTree(input: TreeInput & { previewKey: string }) {
  return attempt(async () => {
    const r = await createHierarchy(await currentActor(), input);
    revalidatePath("/hierarchies");
    return r;
  });
}

/** Adds, moves or ends one item from a month on. */
export async function changeTree(input: { change: "add" | "move" | "end"; hierarchyId: string; version: number; from: string; itemId?: string; name?: string; parentId: string; ownerId?: string }) {
  return attempt(async () => {
    const actor = await currentActor();
    const c = input?.change;
    if (c === "add") await addItem(actor, input as Parameters<typeof addItem>[1]);
    else if (c === "move") await moveItem(actor, input as Parameters<typeof moveItem>[1]);
    else await endItem(actor, input as Parameters<typeof endItem>[1]);
    revalidatePath(`/hierarchies/${input.hierarchyId}`);
    return { done: true };
  });
}
