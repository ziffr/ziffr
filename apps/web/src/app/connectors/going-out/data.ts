// GLOSSARY: Workspace Role. Who the Going out rows are for, with the same checks as the former screens had (spec 0095).
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";

/** The person, and whether they are an Owner or Admin outside the demo. */
export async function goingOut() {
  const actor = await currentActor();
  const demo = await isDemo();
  return { actor, demo, admin: !demo && (actor.role === "owner" || actor.role === "admin") };
}
