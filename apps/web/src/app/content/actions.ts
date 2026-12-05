"use server";
// Content (GLOSSARY: Content, View Link; spec 0084 tickets C3 and C4): the bulk bar's server actions. They only call the
// core, which checks the Role, the Workspace and every id.
import { revalidatePath } from "next/cache";
import { bulkContentAction, type ContentBulkAnswer } from "@ziffr/core/content-bulk";
import { handOverContent, type ContentHandoverAnswer } from "@ziffr/core/content-handover";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Revokes the View Links among the ticked rows; answers one result per id. */
export async function revokeTickedLinks(ids: number[]): Promise<ContentBulkAnswer | { error: string }> {
  return attempt(async () => {
    const r = await bulkContentAction(await currentActor(), { action: "revoke_view_links", ids });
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
