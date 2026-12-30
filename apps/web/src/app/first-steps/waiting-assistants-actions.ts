"use server";
// Ends an assistant connection that has no Workspace yet (spec 0134): a thin call into the core, which checks it is the person's own.
import { revalidatePath } from "next/cache";
import { disconnectFirstConnection } from "@ziffr/core/assistant-first-workspace";
import { viewerId } from "@/lib/viewer";

/** Disconnects one waiting assistant. */
export async function disconnectWaiting(form: FormData): Promise<void> {
  await disconnectFirstConnection(await viewerId(), String(form.get("connection") ?? ""));
  revalidatePath("/first-steps");
  revalidatePath("/settings/assistants");
}
