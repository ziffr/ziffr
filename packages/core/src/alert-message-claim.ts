// The daily limit of Alert messages (GLOSSARY: Alert; spec 0032): one claim for every message an Alert sends, the notice of a
// stopped Alert included, so the day it counts in is written in one place.
import { db } from "./db";
import { effectiveLimit } from "./limits";
import { sendingLimit } from "./sending-limit";

/** Claims one Alert message for a person today, inside the person's and the Workspace's daily limits: "send", "note" (the one
 * note that more Alerts fired than may be sent) or anything else for nothing. */
export async function claimAlertMessage(ws: string, person: string): Promise<unknown> {
  const { data } = await db().rpc("claim_alert_message", { p_ws: ws, p_person: person, p_day: new Date().toISOString().slice(0, 10), p_per_person: await effectiveLimit("alertMessagesPerPerson", ws, person), p_per_workspace: await sendingLimit("alertMessagesPerWorkspace") });
  return data;
}
