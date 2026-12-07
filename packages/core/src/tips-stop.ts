// The stop link of a Tip (GLOSSARY: Tip; spec 0091): one click, no sign-in (RFC 8058), stops Tips and nothing else.
// Security: the token is untrusted. It is signed for one person and this one use (unsubscribe-token.ts), and its shape
// and signature are checked before anything is looked up, so a made-up one costs no query. It reveals nothing and can
// only ever switch Tips off: only the person switches them on again.
import { db } from "./db";
import { ServerFault } from "./server-fault";
import { unsubscribeSigner } from "./unsubscribe-token";

const signer = unsubscribeSigner("ziffr/tips-stop/v1", /^[\x21-\x7e]{1,128}$/, 128);

/** Whether a stop link can be signed here at all; where it cannot, no Tip is sent. */
export const tipsStopAvailable = signer.available;

/** The token of a person's stop link, or null when this Installation has no key to sign with. */
export const signTipsStopToken = signer.sign;

/** Whether the link's token is one Ziffr signed for stopping Tips (for the page that asks first). */
export const tipsStopTokenValid = (token: unknown): boolean => signer.verify(token) !== null;

/** Switches Tips off for the person the token names and records that the stop link did it. False for any token Ziffr did
 * not sign. Used again, or by someone who already said no, it keeps the first record. */
export async function stopTipsByToken(token: unknown, now = new Date()): Promise<boolean> {
  const personId = signer.verify(token);
  if (personId === null) return false;
  const { error } = await db().from("tip_choices").update({ wants: false, chosen_at: now.toISOString(), chosen_where: "stop_link" }).eq("person_id", personId).eq("wants", true);
  if (error) throw new ServerFault("Ziffr could not stop your tips. Try again in a moment.");
  return true;
}
