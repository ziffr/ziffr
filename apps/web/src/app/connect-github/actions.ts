// The actions of "Connect your GitHub repository" (spec 0144; GLOSSARY: Starter Kit, Feed Key): each only calls the core,
// which checks who asks. Never in the demo.
"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { connectRepository, createGithubKey, setUpGithubNumbers } from "@ziffr/core/github-connect";
import { attempt } from "@/lib/action-result";
import { DEMO_COOKIE, isDemo } from "@/lib/auth";
import { currentActor, WORKSPACE_COOKIE } from "@/lib/viewer";

const actor = async () => {
  if (await isDemo()) throw new Forbidden("The demo cannot be changed.");
  return currentActor();
};

/** Step 1: finds or makes the repository's Workspace and switches to it. */
export async function connect(repository: string, useCurrent: boolean) {
  return attempt(async () => {
    const id = await connectRepository(await actor(), repository, useCurrent);
    const jar = await cookies();
    jar.set(WORKSPACE_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/" });
    jar.delete(DEMO_COOKIE);
    redirect("/connect-github");
  });
}

/** Step 2: makes the ticked numbers. */
export async function makeNumbers(keys: string[]) {
  return attempt(async () => {
    await setUpGithubNumbers(await actor(), keys);
    revalidatePath("/connect-github");
  });
}

/** Step 3: a new Feed Key, answered once to the person who asked and kept nowhere else. */
export async function newKey() {
  return attempt(async () => ({ secret: await createGithubKey(await actor()) }));
}
