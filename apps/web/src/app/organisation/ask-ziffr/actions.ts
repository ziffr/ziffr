"use server";
// The Organisation's Model Key for Ask Ziffr (spec 0119; GLOSSARY: Model Key, Organisation Admin): thin calls into the core, which checks that the person
// is an Organisation Admin, that the Admin screens exist, the shape of the key and the one test call. They act as the signed-in person only (never a
// Stand-in's Actor, never a key), on the Organisation of the Workspace being looked at, never on an id from the browser. The key is never returned,
// logged or echoed in an error.
import { revalidatePath } from "next/cache";
import { refuseInDemo } from "@ziffr/core/demo";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { removeOrganisationModelKey, saveOrganisationModelKey, testOrganisationModelKey } from "@ziffr/core/organisation-model-key";
import { isModelProvider } from "@ziffr/core/model-provider";
import { attempt } from "@/lib/action-result";
import { isDemo } from "@/lib/auth";
import { currentWorkspaceId, DEMO_WORKSPACE_ID, viewerId } from "@/lib/viewer";

/** The longest key a form may send; the core's own check of the provider's key format is stricter. */
const KEY_MAX = 400;

async function asAdmin<T>(operation: string, work: (personId: string, organisationId: string) => Promise<T>): Promise<T> {
  if (await isDemo()) refuseInDemo({ workspaceId: DEMO_WORKSPACE_ID }, operation);
  const personId = await viewerId();
  const organisation = await organisationOfWorkspaceId(await currentWorkspaceId());
  const done = await work(personId, organisation.id);
  revalidatePath("/organisation/ask-ziffr");
  return done;
}

/** Sets or replaces the Organisation's key (an Organisation Admin). */
export async function saveOrganisationAskKey(input: { provider: string; key: string }) {
  return attempt(async () => asAdmin("organisation-ask-ziffr:saveOrganisationAskKey", async (personId, organisationId) => {
    if (!isModelProvider(input?.provider)) throw new Error("Choose one of the providers in the list.");
    if (typeof input.key !== "string" || input.key.length === 0 || input.key.length > KEY_MAX) throw new Error("That does not look like a key from your provider. Copy it again from your provider's page for keys.");
    await saveOrganisationModelKey({ personId }, organisationId, { provider: input.provider, key: input.key });
  }));
}

/** Removes the Organisation's key; Workspaces that copied it keep their own. */
export async function removeOrganisationAskKey() {
  return attempt(async () => asAdmin("organisation-ask-ziffr:removeOrganisationAskKey", (personId, organisationId) => removeOrganisationModelKey({ personId }, organisationId)));
}

/** Tests the Organisation's key with one small call: "Works" or the plain words of what is wrong. */
export async function testOrganisationAskKey() {
  return attempt(async () => asAdmin("organisation-ask-ziffr:testOrganisationAskKey", async (personId, organisationId) => { await testOrganisationModelKey({ personId }, organisationId); }));
}
