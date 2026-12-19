"use server";
// Ask Ziffr's settings (spec 0119, ticket 10; GLOSSARY: Ask Ziffr, Model Key): thin calls into the core, which checks Owner or Admin, the plan
// and the tick on the privacy notice again. Every input is checked here for shape and size before it goes on: the provider is one of Ziffr's
// fixed list, the key a bounded string, the tick exactly true, the caps whole numbers. The key is never returned, logged or echoed in an error.
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";
import { refuseInDemo } from "@ziffr/core/demo";
import { isModelProvider } from "@ziffr/core/model-provider";
import { removeModelKey, replaceModelKey, saveModelKey, setChatWrites, setModelKeyEnabled, testStoredModelKey, copyOrganisationModelKey } from "@ziffr/core/model-key";
import { setAskCaps } from "@ziffr/core/ask-usage";

/** What the form sends to add or replace a key. */
export type AskKeyInput = { provider: string; key: string; privacyAcknowledged: boolean };

/** The longest key a form may send; the core's own check of the provider's key format is stricter. */
const KEY_MAX = 400;

/** Checks the shape of what a browser sent, and returns only the three fields the core takes. */
function keyInput(input: AskKeyInput): AskKeyInput {
  if (!isModelProvider(input?.provider)) throw new Error("Choose one of the providers in the list.");
  if (input.privacyAcknowledged !== true) throw new Error("Tick the box to say you have read where the questions go, then save the key.");
  if (typeof input.key !== "string" || input.key.length === 0 || input.key.length > KEY_MAX) throw new Error("That does not look like a key from your provider. Copy it again from your provider's page for keys.");
  return { provider: input.provider, key: input.key, privacyAcknowledged: true };
}

/** Adds the Workspace's Model Key (Owner or Admin, on a plan that includes it). */
export async function saveAskKey(input: AskKeyInput) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "ask-ziffr-actions:saveAskKey");
    await saveModelKey(actor, keyInput(input));
    revalidatePath("/settings/workspace");
  });
}

/** Replaces the Model Key; the caps and the on/off stay. */
export async function replaceAskKey(input: AskKeyInput) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "ask-ziffr-actions:replaceAskKey");
    await replaceModelKey(actor, keyInput(input));
    revalidatePath("/settings/workspace");
  });
}

/** Removes the Model Key; Ask Ziffr then gives the open-question reply of the free Round-up. */
export async function removeAskKey() {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "ask-ziffr-actions:removeAskKey");
    await removeModelKey(actor);
    revalidatePath("/settings/workspace");
  });
}

/** The kill switch: Ask Ziffr off or on for the Workspace, the key stays. */
export async function setAskEnabled(on: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "ask-ziffr-actions:setAskEnabled");
    await setModelKeyEnabled(actor, on === true);
    revalidatePath("/settings/workspace");
  });
}

/** Sets the two daily caps; the core checks the bounds. */
export async function setAskLimits(person: number, workspace: number) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "ask-ziffr-actions:setAskLimits");
    await setAskCaps(actor, { person: Number(person), workspace: Number(workspace) });
    revalidatePath("/settings/workspace");
  });
}

/** Chat writes (spec 0123): lets Ask Ziffr prepare changes for people to confirm in chat; off by default. The core checks Owner or Admin and the plan. */
export async function setAskChatWrites(on: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "ask-ziffr-actions:setAskChatWrites");
    await setChatWrites(actor, on === true);
    revalidatePath("/settings/workspace");
  });
}

/** Copies the Organisation's Model Key into this Workspace (Owner or Admin of it, on a plan that includes it), after the privacy box is ticked here.
 * The browser sends only the tick: the key never passes through it, and the Organisation is the Workspace's own, found by the core. */
export async function copyOrganisationAskKey(privacyAcknowledged: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "ask-ziffr-actions:copyOrganisationAskKey");
    await copyOrganisationModelKey(actor, { privacyAcknowledged: privacyAcknowledged === true });
    revalidatePath("/settings/workspace");
  });
}

/** Tests the stored key with one small call: "Works", or the plain words of what is wrong; never any text of the provider's. */
export async function testAskKey() {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "ask-ziffr-actions:testAskKey");
    await testStoredModelKey(actor);
    revalidatePath("/settings/workspace");
  });
}
