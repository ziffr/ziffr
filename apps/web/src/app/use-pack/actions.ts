"use server";
// The guided Pack set-up's server actions (spec 0068; GLOSSARY: Pack). They hand what the browser sent to the core
// unread: it checks that the person is an Owner or Admin of this Workspace and never in the demo, every id, key, name,
// address and number, and every limit, before anything is written.
import { revalidatePath } from "next/cache";
import { Refused, type Actor } from "@ziffr/core/actor";
import { noteFirstStepsLeft } from "@ziffr/core/first-steps";
import { makeKitWorkspace } from "@ziffr/core/kit-workspace";
import { changePackHolder, packHolderPlan, type PackHolderPick } from "@ziffr/core/pack-after-holder";
import { askAfterSetUp } from "@ziffr/core/pack-after-ask";
import { confirmPackNumber, invitePackPeople, packInvite, sendFirstPackNumber } from "@ziffr/core/pack-after-invite";
import { setPackNumbers } from "@ziffr/core/pack-after-numbers";
import { setPackProviders } from "@ziffr/core/pack-after-providers";
import { makePackFeedKey, packNextState } from "@ziffr/core/pack-set-up-next";
import { checkStart, setUpPackHierarchies, startPackStep, type PackStartRef } from "@ziffr/core/pack-start";
import type { SetupRun } from "@ziffr/core/pack-setup";
import type { StartChoices, StartPerson } from "@ziffr/core/pack-start-steps";
import { cookies, headers } from "next/headers";
import { attempt } from "@/lib/action-result";
import { DEMO_COOKIE } from "@/lib/auth";
import { SITE_URL } from "@/lib/sign-in";
import { currentActor, WORKSPACE_COOKIE } from "@/lib/viewer";

// A read after the set-up, and a change after it, whose pages are read again once it ends: one stopped half way has
// changed things too.
async function asked<T>(read: (actor: Actor) => Promise<T>) {
  return attempt(async () => read(await currentActor()));
}
async function changed<T>(work: (actor: Actor) => Promise<T>) {
  return asked(async (actor) => {
    try {
      return await work(actor);
    } finally {
      revalidatePath("/", "layout");
    }
  });
}

// Only while the person still looks at the Workspace the page was drawn for: a tab left open, the Back button or a shared
// link must not write into another one. The id is only compared, never used to pick a Workspace.
function drawnFor(actor: Actor, workspaceId: string): Actor {
  if (actor.workspaceId !== workspaceId) throw new Refused("You switched Workspaces in another tab. Reload this page.");
  return actor;
}

/** Makes the new Workspace a Starter Kit goes into and switches to it, answering its id; the core checks who may and reads
 * the name. */
export async function makeWorkspaceForKit(workspaceId: string, name: string) {
  return changed(async (actor) => {
    const id = await makeKitWorkspace(drawnFor(actor, workspaceId), name);
    const jar = await cookies();
    jar.set(WORKSPACE_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/" });
    jar.delete(DEMO_COOKIE);
    return { id };
  });
}

/** Makes the Hierarchies of a Starter Kit that holds nothing else to set up. */
export async function setUpHierarchies(workspaceId: string, installId: number) {
  return changed(async (actor) => setUpPackHierarchies(drawnFor(actor, workspaceId), Number(installId)));
}

/** From First Steps: notes that the Owner leaves the first number for later, so that Home does not lead them back. */
export async function leaveFirstSteps() {
  return asked(async (actor) => noteFirstStepsLeft(actor));
}

/** What the answers would make; nothing is written. */
export async function checkPackStart(ref: PackStartRef, choices: StartChoices) {
  return asked(async (actor) => checkStart(actor, ref, choices));
}

/** Takes one step of setting a Pack up: the first without `run`, each further one with the `run` the last answered, and
 * "Try again" without. */
export async function takePackStartStep(workspaceId: string, ref: PackStartRef, choices: StartChoices, run: SetupRun | null = null) {
  return attempt(async () => {
    const actor = drawnFor(await currentActor(), workspaceId);
    let more = false;
    try {
      const step = await startPackStep(actor, ref, choices, run);
      more = !step.done;
      return step;
    } finally {
      // The pages are read again once it ends, done or stopped: a stop has made things too.
      if (!more) revalidatePath("/", "layout");
    }
  });
}

/** Where the invitations of a set-up stand, and the numbers an Owner may send first. */
export async function readPackInvite(installId: number) {
  return asked((actor) => packInvite(actor, installId));
}

/** Sends the first request of a set-up to the people who submit what it made, after a test copy to the person pressing
 * if `test`. The server reads who is asked from the set-up; the browser names only the install and the tick. */
export async function askPeopleNow(installId: number, test: boolean) {
  return changed((actor) => askAfterSetUp(actor, installId, test));
}

/** The steps a set-up Pack lists to finish outside Ziffr, as the last screen first shows them: filled. Nothing is made. */
export async function readPackNext(installId: number) {
  return asked((actor) => packNextState(actor, installId, SITE_URL));
}

/** Makes a new Feed and its Feed Key, at the person's press. The key is in this answer only: the browser names nothing but
 * the install. */
export async function finishPackNext(installId: number) {
  return changed((actor) => makePackFeedKey(actor, installId));
}

/** Records the Owner's first number of a set-up, without any message. */
export async function sendPackNumber(installId: number, metricId: number, text: string, whose: string | null) {
  return changed((actor) => sendFirstPackNumber(actor, installId, metricId, text, whose));
}

/** Confirms the person's own check of a value of a set-up. */
export async function confirmPackCheck(installId: number, actionId: number) {
  return changed((actor) => confirmPackNumber(actor, installId, actionId));
}

/** Invites the ticked people of a set-up, one invitation each. */
export async function invitePeople(installId: number, personIds: string[]) {
  return changed((actor) => invitePackPeople(actor, installId, personIds));
}

/** Chooses who provides the numbers nobody provides. */
export async function choosePackProviders(installId: number, providers: StartPerson[], listed: number[]) {
  return changed((actor) => setPackProviders(actor, installId, providers, listed));
}

/** Writes the asked numbers as the targets of a period. */
export async function savePackNumbers(installId: number, input: unknown) {
  return changed((actor) => setPackNumbers(actor, installId, input));
}

/** What putting a Member into a Position would change; nothing is written. */
export async function readHolderPlan(installId: number, pick: PackHolderPick) {
  return asked((actor) => packHolderPlan(actor, installId, pick));
}

/** Makes the change of who approves that was shown, with the Shares ticked. */
export async function changeHolder(installId: number, input: PackHolderPick & { shares: string[]; mark: string }) {
  return changed((actor) => changePackHolder(actor, installId, input));
}
