"use server";
// Hierarchies (spec 0131; GLOSSARY: Hierarchy, Hierarchy Item): thin calls into ee/hierarchies, which decides for the
// signed-in Owner or Admin and checks every input. The tree file's text is held for the request only, never stored.
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";
import { addItem, applySubmitterChange, previewSubmitterChange, type SubmitterRequest, attachNumber, createHierarchy, editNumber, setTellLeads, endItem, giveItemAccess, moveItem, previewHierarchy, removeItemAccess, removeNumber, restoreNumber, setRollUp, type TreeInput } from "@ziffr/ee-hierarchies";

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

/** Attaches a number to a Hierarchy. */
export async function addNumber(input: { hierarchyId: string; name: string; rule: string; period: string; aggregation: string; unit: string }) {
  return attempt(async () => {
    await attachNumber(await currentActor(), input);
    revalidatePath(`/hierarchies/${input.hierarchyId}`);
    return { done: true };
  });
}

/** Changes a number's name, rule, unit or period. */
export async function changeNumber(input: { hierarchyId: string; numberId: string; name: string; rule: string; period: string; unit: string }) {
  return attempt(async () => {
    await editNumber(await currentActor(), input);
    revalidatePath(`/hierarchies/${input.hierarchyId}`);
    return { done: true };
  });
}

/** Turns the message to each upper item's lead, that everything below is in, on or off. */
export async function changeTellLeads(input: { hierarchyId: string; numberId: string; on: boolean }) {
  return attempt(async () => {
    await setTellLeads(await currentActor(), input);
    revalidatePath(`/hierarchies/${input.hierarchyId}`);
    return { done: true };
  });
}

/** Takes a number off a Hierarchy; its recorded values are kept. */
export async function dropNumber(input: { hierarchyId: string; numberId: string }) {
  return attempt(async () => {
    await removeNumber(await currentActor(), input);
    revalidatePath(`/hierarchies/${input.hierarchyId}`);
    return { done: true };
  });
}

/** Brings a removed number back, with the values it had. */
export async function bringBackNumber(input: { hierarchyId: string; numberId: string }) {
  return attempt(async () => {
    await restoreNumber(await currentActor(), input);
    revalidatePath(`/hierarchies/${input.hierarchyId}`);
    return { done: true };
  });
}

/** Says from which period on which figure of a number rolls up. */
export async function changeRollUp(input: { hierarchyId: string; numberId: string; ownCounts: boolean; from: string }) {
  return attempt(async () => {
    await setRollUp(await currentActor(), input);
    revalidatePath(`/hierarchies/${input.hierarchyId}`);
    return { done: true };
  });
}

/** Gives a person or a Group access on an item, or takes it away. */
export async function changeItemAccess(input: { hierarchyId: string; itemId: string; personId?: string; groupId?: number; remove?: boolean }) {
  return attempt(async () => {
    const actor = await currentActor();
    if (input?.remove) await removeItemAccess(actor, input);
    else await giveItemAccess(actor, input);
    revalidatePath(`/hierarchies/${input.hierarchyId}`);
    return { done: true };
  });
}

/** How many numbers the change of Submitters would reach, without making it. */
export async function previewSubmitters(input: SubmitterRequest) {
  return attempt(async () => previewSubmitterChange(await currentActor(), input));
}

/** Adds or removes Submitters on an item and everything below it. */
export async function changeSubmitters(input: SubmitterRequest) {
  return attempt(async () => {
    const r = await applySubmitterChange(await currentActor(), input);
    revalidatePath(`/hierarchies/${String(input.hierarchyId)}`);
    return r;
  });
}
