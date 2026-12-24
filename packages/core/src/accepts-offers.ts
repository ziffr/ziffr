// Accepts Offers (GLOSSARY: Accepts Offers, Offer; spec 0088 ticket 3, #1992): the Workspace setting that decides whether
// anyone may offer it Metrics. An Owner switches it; off is the default everywhere. Switching it off ENDS every live Offer
// to the Workspace (withdrawn_at, final: switching on again never brings one back), in the same transaction as the switch.
// The read function for Offered Metrics refuses a target that does not accept on every read anyway (offered-metrics.ts);
// ending the rows makes the record say so too.
import { Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { openNames } from "./sealed-columns";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";

/** Whether Offers are switched on for this Installation (installation_settings ZIFFR_OFFERS, off unless "true", "1" or
 * "yes"). Offers cannot be made until a later ticket of spec 0088, so until then nobody sees the Accepts Offers switch;
 * switch it on to try the screen. Not on the Installation settings page: it is a build gate, not a choice. */
export async function offersAreOn(): Promise<boolean> {
  const { data, error } = await db().from("installation_settings").select("value").eq("name", "ZIFFR_OFFERS").maybeSingle();
  if (error) throw new Error("The Installation could not be read.");
  return ["true", "1", "yes"].includes(String(data?.value ?? "").trim().toLowerCase());
}

/** Whether the actor's Workspace accepts Offers now, for any member. A read that fails is an error, never "yes". */
export async function workspaceAcceptsOffers(actor: Pick<Actor, "workspaceId">): Promise<boolean> {
  const { data, error } = await db().from("workspaces").select("accepts_offers").eq("id", actor.workspaceId).maybeSingle();
  if (error) throw new Error("The Accepts Offers setting could not be read.");
  return data?.accepts_offers === true;
}

/** Switches Accepts Offers on or off for the actor's Workspace, for its Owner only (never a key); audited (by the database, in the same step). Off ends every
 * live Offer to the Workspace and the Audit Log says how many (a count only: no Metric and no source Workspace is named,
 * as this Workspace reads the log). On is refused while Offers are off for the Installation, and in the demo, a Practice Workspace and a Trial Workspace. Already as
 * asked: nothing changes and nothing is written. Answers the number of Offers ended (0 when switched on or unchanged). */
export async function setAcceptsOffers(actor: Actor | KeyActor, on: unknown): Promise<{ on: boolean; ended: number }> {
  if (actor.key || actor.role !== "owner") throw new Forbidden("Only an Owner of the Workspace switches Accepts Offers.");
  if (typeof on !== "boolean") throw new Error("Switch Accepts Offers on or off.");
  if (on) {
    const { data, error } = await db().from("workspaces").select("practice_for, trial_ends_at").eq("id", actor.workspaceId).maybeSingle();
    if (error || !data) throw new Error("The Accepts Offers setting could not be saved.");
    if (actor.workspaceId === DEMO_WORKSPACE_ID || data.practice_for !== null || data.trial_ends_at !== null) {
      throw new Forbidden("A demo, Practice or trial Workspace cannot accept Offers.");
    }
    // Here and not only on the screen, so no caller switches it on early. Switching off is always allowed.
    if (!(await offersAreOn())) throw new Refused("Offers are not available yet.");
  }
  if (actor.checkOnly) return { on, ended: 0 };
  // The Audit Log entry is written by the function itself, in the same transaction as the switch, so the switch cannot
  // change without it. It holds a count and two words, nothing a person typed. Nothing is written when nothing changes.
  const { data: me } = await db().from("profiles").select("id, name").eq("id", actor.personId).maybeSingle();
  const name = me ? String((await openNames(actor.workspaceId, [me]))[0]?.name ?? "") : "";
  const { data, error } = await db().rpc("set_accepts_offers", { p_workspace: actor.workspaceId, p_on: on, p_by: actor.personId, p_by_name: name });
  if (error) throw new Error("The Accepts Offers setting could not be saved.");
  if (data === null || data === undefined) return { on, ended: 0 };
  const ended = Number(data);
  return { on, ended };
}
