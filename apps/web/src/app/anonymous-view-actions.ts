"use server";
// Anonymous standing views of a fund (GLOSSARY: Peer standing; spec 0097 Part B, ticket 7): thin calls into the paid feature, which asks the
// gate and then the core. The core checks the Owner, the Offers and every id again; nothing here reads the database.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { refuseInDemo } from "@ziffr/core/demo";
import { publishAnonymousView, withdrawAnonymousView } from "@ziffr/ee-peer-standing";

/** Publishes an anonymous view to one company of the Organisation. */
export async function publishView(request: unknown) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "anonymous-view-actions:publishView");
    const done = await publishAnonymousView(actor, request);
    revalidatePath("/settings/workspace");
    return done;
  });
}

/** Withdraws a published view; the company loses it from its next read. */
export async function withdrawView(viewId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "anonymous-view-actions:withdrawView");
    const done = await withdrawAnonymousView(actor, viewId);
    revalidatePath("/settings/workspace");
    return done;
  });
}
