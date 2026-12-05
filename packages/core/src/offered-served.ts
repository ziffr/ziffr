// Whether the Offer an Alert watches is still served to its person (GLOSSARY: Offer, Offered Metric; spec 0088 ticket 8, #1997).
// Its own file so the Delivery send (internal/delivery-send.ts) can ask it without a cycle through deliveries.ts.
import type { Actor } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { db } from "./db";
import { readOfferedMetrics } from "./offered-metrics";

/** Whether the Offer an Alert watches is still served to its person now: "served", "ended" (the Offer is gone, withdrawn,
 * its maker lost the right, the target stopped accepting, or the Metric is archived or deleted in the source) or "person"
 * (they are a Guest now or no longer in the Workspace, or the Installation switch for Offers is off: nothing is sent, but
 * nothing is stopped either, as it is not the Offer that ended). */
export async function offerServedTo(ws: string, person: string, metricId: number): Promise<"served" | "ended" | "person"> {
  if (!(await offersAreOn())) return "person";
  const { data: me, error } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", person).maybeSingle();
  if (error) throw new Error("The membership could not be read.");
  if (!me || me.role === "guest") return "person";
  const read = await readOfferedMetrics({ personId: person, workspaceId: ws, role: me.role as Actor["role"] }, [metricId], "member");
  return read[metricId] ? "served" : "ended";
}

