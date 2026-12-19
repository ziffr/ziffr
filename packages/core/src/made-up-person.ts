// A made-up person (GLOSSARY: Showcase Visit, Practice Workspace): the one refusal for what must never come from somebody who is
// not a real person. A made-up profile (profiles.made_up_in set) has no sign-in, so a visit as them (spec 0098) is borrowed: what
// outlives the visit or reaches outside it (a key, a Webhook, an assistant, an invitation, a link, a profile) is refused in the core,
// whichever page or action asks, not only by the path a menu points to. Judged from the database, never from the Actor's claim.
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";

/** Refuses the actor if they are a made-up person; `what` names the thing in the words of the refusal. A failed read refuses. */
export async function assertNotMadeUp(actor: Pick<Actor, "personId">, what: string): Promise<void> {
  const { data, error } = await db().from("profiles").select("made_up_in").eq("id", actor.personId).maybeSingle();
  if (error || data?.made_up_in) throw new Forbidden(`A made-up person cannot ${what}.`);
}

/** True if the actor is a made-up person (a failed read counts as one, so nothing outlives a doubtful visit). */
export async function isMadeUp(actor: Pick<Actor, "personId">): Promise<boolean> {
  const { data, error } = await db().from("profiles").select("made_up_in").eq("id", actor.personId).maybeSingle();
  return !!error || !!data?.made_up_in;
}
