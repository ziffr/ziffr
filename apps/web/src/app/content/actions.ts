"use server";
// Content (GLOSSARY: Content, View Link; spec 0084 ticket C3): the bulk bar's one server action. It only calls the core,
// which checks the Role, the Workspace and every id.
import { revalidatePath } from "next/cache";
import { bulkContentAction, type ContentBulkAnswer } from "@ziffr/core/content-bulk";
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
