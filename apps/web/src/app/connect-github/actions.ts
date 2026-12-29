// The actions of "Connect your GitHub repository" (spec 0144; GLOSSARY: Starter Kit, Feed Key): each only calls the core,
// which checks who asks. Never in the demo.
"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { connectRepository, createGithubKey, setUpGithubNumbers } from "@ziffr/core/github-connect";
import { attempt } from "@/lib/action-result";
import { DEMO_COOKIE, isDemo } from "@/lib/auth";
import { currentActor, WORKSPACE_COOKIE } from "@/lib/viewer";

const actor = async () => {
  if (await isDemo()) throw new Forbidden("The demo cannot be changed.");
  return currentActor();
};

// Only while the person still looks at the Workspace the page was drawn for: a tab left open while another switched
// Workspaces must not write into the other one. The id is only compared, never used to pick a Workspace.
const drawnFor = async (workspaceId: string) => {
  const current = await actor();
  if (current.workspaceId !== workspaceId) throw new Refused("You switched Workspaces in another tab. Reload this page.");
  return current;
};

/** Step 1: finds or makes the repository's Workspace and switches to it. */
export async function connect(workspaceId: string, repository: string, useCurrent: boolean) {
  return attempt(async () => {
    const id = await connectRepository(await drawnFor(workspaceId), repository, useCurrent);
    const jar = await cookies();
    jar.set(WORKSPACE_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/" });
    jar.delete(DEMO_COOKIE);
    redirect("/connect-github");
  });
}

/** Step 2: makes the ticked numbers. */
export async function makeNumbers(workspaceId: string, keys: string[]) {
  return attempt(async () => {
    await setUpGithubNumbers(await drawnFor(workspaceId), keys);
    revalidatePath("/connect-github");
  });
}

/** Step 3: a new Feed Key, answered once to the person who asked and kept nowhere else. */
export async function newKey(workspaceId: string) {
  return attempt(async () => ({ secret: await createGithubKey(await drawnFor(workspaceId)) }));
}
