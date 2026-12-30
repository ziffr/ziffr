// The actions of "Connect your GitHub repository" (spec 0144; GLOSSARY: Starter Kit, Feed): each only calls the core,
// which checks who asks. Never in the demo.
"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { connectRepository, githubAddLink, githubNotice, githubUseBranch, prepareGithub, setUpGithubNumbers } from "@ziffr/core/github-connect";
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

/** The notice alone, for a page that waits for the numbers; the core decides who is told. A failed read is thrown, so
 * the page keeps what it shows. */
export async function githubNoticeNow() {
  return (await isDemo()) ? null : githubNotice(await currentActor());
}

/** Finds or makes the repository's Workspace, sets everything up, switches to it and answers the link to GitHub. The
 * link carries the file, which holds no secret. */
export async function connect(workspaceId: string, repository: string, useCurrent: boolean) {
  return attempt(async () => {
    const current = await drawnFor(workspaceId);
    const id = await connectRepository(current, repository, useCurrent);
    const jar = await cookies();
    jar.set(WORKSPACE_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/" });
    jar.delete(DEMO_COOKIE);
    revalidatePath("/connect-github");
    return { open: await githubAddLink(current.personId, id) };
  });
}

/** Sets up what is still missing, or lets a repository whose key was revoked send again. */
export async function prepare(workspaceId: string) {
  return attempt(async () => {
    await prepareGithub(await drawnFor(workspaceId), { allowAgain: true });
    revalidatePath("/connect-github");
  });
}

/** Stores the branch the person is adding the file to, "main" or "master"; the core refuses anything else. */
export async function useBranch(workspaceId: string, branch: string) {
  return attempt(async () => {
    await githubUseBranch(await drawnFor(workspaceId), branch);
  });
}

/** Makes the numbers ticked under "Choose other numbers". */
export async function makeNumbers(workspaceId: string, keys: string[]) {
  return attempt(async () => {
    await setUpGithubNumbers(await drawnFor(workspaceId), keys);
    revalidatePath("/connect-github");
  });
}
