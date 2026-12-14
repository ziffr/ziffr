"use server";
// One button for the usage Starter Kits (#2348; GLOSSARY: Usage Feed, Starter Kit): a thin call into the core, which
// checks who may, again, on every call.
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action-result";
import { signedInActor } from "@/lib/installation";
import { currentActor } from "@/lib/viewer";
import { setUpUsage, type UsageKind } from "@ziffr/core/usage-set-up";

/** Sets up one of the two in the current Workspace. The second factor of this session goes along for the Installation's. */
export async function setUpUsageFigures(kind: UsageKind) {
  return attempt(async () => {
    const actor = await currentActor();
    const signedIn = kind === "operations" ? await signedInActor() : null;
    const assurance = signedIn?.personId === actor.personId ? signedIn.assurance : null;
    const made = await setUpUsage({ ...actor, assurance }, kind === "operations" ? "operations" : "workspace");
    revalidatePath("/settings/usage");
    return made;
  });
}
