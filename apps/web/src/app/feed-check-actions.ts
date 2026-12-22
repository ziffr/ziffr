"use server";
// Check my setup on a Feed (spec 0130, decision 4; GLOSSARY: Feed Check): a thin call into the core (@ziffr/core/feed-check), which
// checks that the person is an Owner or Admin, that the Feed is this Workspace's, and limits how often a check runs. A pasted Feed Key is
// handed to the core once and is in nothing this file returns, logs or revalidates.
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { checkFeedSetup } from "@ziffr/core/feed-check";

/** Runs the check for one Feed; `key` is a Feed Key the person pasted to learn whether it is one of this Feed's keys (optional). */
export async function checkFeedSetupAction(feedId: string, key?: string) {
  return attempt(async () => checkFeedSetup(await currentActor(), String(feedId ?? ""), { key: typeof key === "string" ? key : undefined }));
}
