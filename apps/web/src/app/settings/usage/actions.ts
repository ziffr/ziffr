"use server";
// One button for the usage Starter Kits (#2348; GLOSSARY: Usage Feed, Starter Kit): a thin call into the core, which
// checks who may, again, on every call.
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { attempt } from "@/lib/action-result";
import { DEMO_COOKIE } from "@/lib/auth";
import { signedInActor } from "@/lib/installation";
import { currentActor, WORKSPACE_COOKIE } from "@/lib/viewer";
import { assertFreshInstallationAdmin } from "@ziffr/core/installation-admins";
import { setUpOperations, setUpUsage, type UsageKind } from "@ziffr/core/usage-set-up";

/** Sets up one of the two: Workspace usage in the current Workspace; Ziffr operations in the person's own Workspace
 * "Your Ziffr", which is then opened.*/
export async function setUpUsageFigures(kind: UsageKind) {
  return attempt(async () => {
    const actor = await currentActor();
    if (kind !== "operations") {
      const made = await setUpUsage(actor, "workspace");
      revalidatePath("/settings/usage");
      return { dashboardId: made.dashboardId };
    }
    // Asked here, not in the core: the server's own command sets these up too and has no sign-in.
    const admin = await signedInActor();
    if (!admin) return { error: "Sign in first." };
    await assertFreshInstallationAdmin(admin);
    const made = await setUpOperations(actor);
    // The core answers a Workspace only to its members, so the person may be switched there.
    const jar = await cookies();
    jar.set(WORKSPACE_COOKIE, made.workspaceId, { httpOnly: true, sameSite: "lax", path: "/" });
    jar.delete(DEMO_COOKIE);
    revalidatePath("/", "layout");
    return { dashboardId: made.dashboardId };
  });
}
