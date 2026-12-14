// The confirmation email of a chat connection (GLOSSARY: Contact, Practice Workspace): what Teams, Telegram and WhatsApp
// share when a Contact asks to be connected: where the email may go, and whether it really left.
import { db } from "./db";
import { addressIn } from "./mail";
import { heldBack } from "./practice";
import { trialHoldsBack } from "./trials";

/** The address a Contact's confirmation goes to, or why it cannot go, in words that start with `cannot`. Nothing is sent from a Practice Workspace or a trial. */
export async function confirmationAddressOrHelp(workspaceId: string, personId: string, connector: "teams" | "telegram" | "email", cannot: string): Promise<{ address: string } | { help: string }> {
  if (await heldBack(workspaceId, connector, { recipientId: personId })) return { help: `${cannot}: nothing is sent from a Practice Workspace.` };
  // A trial sends nothing to a Contact (ADR 0015).
  if (await trialHoldsBack(workspaceId, personId)) return { help: `${cannot}: this trial workspace sends nothing to Contacts.` };
  const address = await addressIn(workspaceId, personId);
  return address ? { address } : { help: `${cannot}: Ziffr has no email address for you to confirm it with. Ask an Owner or Admin of the workspace, or the person who asks you for these numbers, for help.` };
}

/** What became of a confirmation email, read back so a chat is never told of an email that did not leave. */
export async function mailStateOf(workspaceId: string, deliveryId: number): Promise<unknown> {
  return (await db().from("deliveries").select("mail_state").eq("id", deliveryId).eq("workspace_id", workspaceId).maybeSingle()).data?.mail_state;
}

/** Whether a read-back state is one of an email that left or is about to. */
export function mailOnItsWay(state: unknown): boolean {
  return state === "sent" || state === "sending" || state === "queued";
}
