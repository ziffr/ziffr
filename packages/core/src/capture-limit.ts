// Limits on values sent without being asked (spec 0077, "Security"; GLOSSARY: Quick add): so many messages and choices
// for one person on one way, in a minute and in a day. A way in (a Connector) takes a turn after it has proven the
// sender and before it reads the message through the capture operation (capture.ts); with no turn left it records
// nothing. Replies to what Ziffr sent have limits of their own and take no turn.
// Visibility: a turn holds who, which way and when, never a word of the message, and nothing of it is shown to anyone.
import { Forbidden, type Actor } from "./actor";
import type { CaptureWay } from "./capture";
import { db } from "./db";

/** Turns one person has on one way, in one Workspace, within a minute. */
export const CAPTURE_TURNS_PER_MINUTE = 10;
/** Turns one person has on one way, in one Workspace, within a day. */
export const CAPTURE_TURNS_PER_DAY = 200;

/** Takes one of the acting person's turns on this way, and says whether there was one left. Where it cannot be
 * counted, there is none: nothing is recorded without a limit. */
export async function takeCaptureTurn(actor: Actor, way: CaptureWay | "whatsapp"): Promise<boolean> {
  if (actor.key || !actor.personId) throw new Forbidden();
  const { data, error } = await db().rpc("claim_capture_turn", {
    p_workspace: actor.workspaceId, p_person: actor.personId, p_way: way,
    p_per_minute: CAPTURE_TURNS_PER_MINUTE, p_per_day: CAPTURE_TURNS_PER_DAY,
  });
  return !error && data === true;
}
