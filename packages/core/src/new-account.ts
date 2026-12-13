// The account a sign-in has only just made (GLOSSARY: Deleted person): someone who opened another address's Invitation
// may undo it. Never an account that existed before, or one with anything tied to it; the database decides that
// (`new_empty_account`), and decides it again in the transaction that erases.
import { Refused } from "./actor";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import { serverAdminAddresses, type InstallationActor } from "./installation-admins";
import { mailboxKey } from "./mail";
import { ServerFault } from "./server-fault";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FAILED = "Ziffr could not check your account. Try again.";

/**
 * Whether the acting person's account was made by this session and is empty. `sessionId` is the `session_id` claim of
 * the verified sign-in, never a value a browser sends; without one the answer is no.
 */
export async function isNewAccount(actor: InstallationActor, sessionId: string | null): Promise<boolean> {
  if (!actor.personId || !sessionId || !UUID.test(sessionId)) return false;
  const { data: who, error: unread } = await db().from("profiles").select("email").eq("id", actor.personId).maybeSingle();
  if (unread) throw new ServerFault(FAILED);
  const address = (who?.email as string | null) ?? null;
  if (!address) return false;
  const { data, error } = await db().rpc("new_empty_account", {
    p_person: actor.personId, p_session: sessionId, p_address: address, p_mailbox: mailboxKey(address), p_server_admins: serverAdminAddresses(),
  });
  if (error) throw new ServerFault(FAILED);
  return data === true;
}

/** Deletes the acting person's new and empty account; refused for any other. */
export async function removeNewAccount(actor: InstallationActor, sessionId: string | null): Promise<void> {
  if (!sessionId || !(await isNewAccount(actor, sessionId))) throw new Refused("This account is no longer new and empty, so Ziffr keeps it.");
  await erasePerson(actor, { onlyNewIn: sessionId });
}
