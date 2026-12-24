// The "Promote" entry on a part's own screen (GLOSSARY: Promotion, spec 0136): a link to the Promotions page with the part ticked.
import { cache } from "react";
import { promotionTargets } from "@ziffr/ee-promotion";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";

/** Whether this person has somewhere to promote to from here; read once per request. Never in the demo. */
const hasTarget = cache(async () => !(await isDemo()) && (await promotionTargets(await currentActor())).length > 0);

/** The link that promotes one part, or null for someone who may not (only an Owner of both Workspaces may). */
export async function promoteHref(kind: "metric" | "dashboard" | "deck" | "workflow", id: number): Promise<string | null> {
  return (await hasTarget()) ? `/settings/promotions?kind=${kind}&part=${id}` : null;
}
