"use server";
// Content (GLOSSARY: Content, View Link; spec 0084 tickets C3 and C4): the bulk bar's server actions. They only call the
// core, which checks the Role, the Workspace and every id.
import { revalidatePath } from "next/cache";
import { archiveContent, type ContentArchiveAnswer } from "@ziffr/core/content-archive";
import { bulkContentAction, bulkCreateViewLinks, type ContentBulkAnswer } from "@ziffr/core/content-bulk";
import { deleteContent, previewContentDelete, type ContentDeletePlan, type ContentDeleteResult } from "@ziffr/core/content-delete";
import { handOverContent, type ContentHandoverAnswer } from "@ziffr/core/content-handover";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Revokes the View Links among the ticked rows; answers one result per id. */
export async function revokeTickedLinks(ids: number[]): Promise<ContentBulkAnswer | { error: string }> {
  return attempt(async () => {
    const r = await bulkContentAction(await currentActor(), { ids });
    revalidatePath("/content");
    return r;
  });
}

/** Makes a live View Link for each ticked Dashboard and Deck; answers one result per item, with the secret of each made link. */
export async function createTickedLinks(items: { kind: string; id: number }[]): Promise<Awaited<ReturnType<typeof bulkCreateViewLinks>> | { error: string }> {
  return attempt(async () => {
    const r = await bulkCreateViewLinks(await currentActor(), { items });
    revalidatePath("/content");
    return r;
  });
}

/** Hands the ticked Dashboards and Decks to another member; answers one result per item. */
export async function handOverTicked(items: { kind: string; id: number }[], toPersonId: string, keepEditor: boolean): Promise<ContentHandoverAnswer | { error: string }> {
  return attempt(async () => {
    const r = await handOverContent(await currentActor(), { items, toPersonId, keepEditor });
    revalidatePath("/content");
    return r;
  });
}

/** Hands everything one person owns, private items included, to another member; answers counts only. */
export async function handOverEverything(fromPersonId: string, toPersonId: string, keepEditor: boolean): Promise<ContentHandoverAnswer | { error: string }> {
  return attempt(async () => {
    const r = await handOverContent(await currentActor(), { fromPersonId, toPersonId, keepEditor });
    revalidatePath("/content");
    return r;
  });
}

/** What deleting the ticked items would do with this tick. Reading only. */
export async function previewContentDeleteAction(items: { kind: string; id: number }[], viewLinks: boolean): Promise<ContentDeletePlan | { error: string }> {
  return attempt(async () => previewContentDelete(await currentActor(), items, { viewLinks }));
}

/** Deletes the previewed items, once the record was downloaded and the words typed; the core checks all of it again. */
export async function deleteContentAction(items: { kind: string; id: number }[], viewLinks: boolean, confirm: string, seen: string): Promise<ContentDeleteResult | { error: string }> {
  return attempt(async () => {
    const r = await deleteContent(await currentActor(), { items, choices: { viewLinks }, confirm, seen });
    revalidatePath("/content");
    return r;
  });
}

/** Archives the ticked Dashboards and Decks, or brings them back; answers one result per item. */
export async function archiveTicked(items: { kind: string; id: number }[], archived: boolean): Promise<ContentArchiveAnswer | { error: string }> {
  return attempt(async () => {
    const r = await archiveContent(await currentActor(), { items, archived });
    revalidatePath("/content");
    return r;
  });
}

/** Archives everything one person owns here, or brings it back; a private item is counted, never named. */
export async function archiveEverything(fromPersonId: string, archived: boolean): Promise<ContentArchiveAnswer | { error: string }> {
  return attempt(async () => {
    const r = await archiveContent(await currentActor(), { fromPersonId, archived });
    revalidatePath("/content");
    return r;
  });
}
