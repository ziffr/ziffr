// What is kept of an Organisation Block when the blocked person's account is deleted (GLOSSARY: Organisation Block; spec 0114), so
// it applies again to a later account with the same address. Only a keyed hash of the address is kept. The hash key is its own
// random key, so changing the Installation's secrets never stops a block from matching; it is stored sealed with ZIFFR_SECRETS_KEY
// (in clear on an Installation without one) and sealed again when that key changes. Nothing here answers a question about an
// address: both calls act on a person the database or the sign-in service named.
import { createHmac, randomBytes } from "node:crypto";
import { db } from "./db";
import { provenSignInAddress } from "./proven-email";
import { openSecretRotating, sealSecret, secretsKey } from "./secrets";
import { ServerFault } from "./server-fault";

const FAILED = "Ziffr could not check this account. Try again in a moment.";
const CONTEXT = "organisation-block-address-key";
const CLEAR = "clear:";

/** The hash key, made on first use. Sealing again under a new secrets key happens here; a key that does not open fails closed. */
async function addressKey(): Promise<Buffer> {
  const read = () => db().from("organisation_block_key").select("stored").abortSignal(new AbortController().signal).maybeSingle();
  const wrap = (hex: string) => (secretsKey() ? sealSecret(hex, CONTEXT) : CLEAR + hex);
  let { data, error } = await read();
  if (!error && !data) {
    // Two first uses at once: one insert wins and both read that one.
    await db().from("organisation_block_key").upsert({ id: 1, stored: wrap(randomBytes(32).toString("hex")) }, { onConflict: "id", ignoreDuplicates: true });
    ({ data, error } = await read());
  }
  if (error || !data) throw new ServerFault(FAILED);
  const stored = data.stored as string;
  const clear = stored.startsWith(CLEAR);
  const opened = clear ? { plain: stored.slice(CLEAR.length), stale: secretsKey() !== null } : openSecretRotating(stored, CONTEXT);
  if (!opened) throw new ServerFault(FAILED);
  // A failure leaves the old form, which still opens; the next use or the job tries again.
  if (opened.stale) await db().from("organisation_block_key").update({ stored: wrap(opened.plain) }).eq("id", 1).eq("stored", stored);
  return Buffer.from(opened.plain, "hex");
}

/** The address normalised as sign-in does it, hashed. */
async function addressHash(address: string): Promise<string> {
  return createHmac("sha256", await addressKey()).update(address.trim().toLowerCase()).digest("hex");
}

/** For the key job, after ZIFFR_SECRETS_KEY changed: seals the hash key under the current one, so the previous can be dropped. */
export async function rewrapOrganisationBlockKey(): Promise<void> {
  const { data, error } = await db().from("organisation_block_key").select("id").limit(1);
  if (error) throw new ServerFault(FAILED);
  if (data.length) await addressKey();
}

/** Before an account is deleted, by any path: stamps each of the person's Organisation Blocks with the hash of their address and
 * their name. Throws when it cannot, so the deletion does not go ahead (the database refuses it too). */
export async function rememberBlocks(personId: string): Promise<void> {
  const { data, error } = await db().from("organisation_blocks").select("organisation_id").eq("person_id", personId).limit(1);
  if (error) throw new ServerFault(FAILED);
  if (!data.length) return;
  const { data: who, error: unread } = await db().from("profiles").select("email").eq("id", personId).maybeSingle();
  if (unread) throw new ServerFault(FAILED);
  // An account whose address another profile already held keeps none on its own; the sign-in service still has it.
  const address = (who?.email as string | null) ?? (await provenSignInAddress(personId));
  if (!address) return;
  const { error: failed } = await db().rpc("remember_organisation_blocks", { p_person: personId, p_address_hash: await addressHash(address) });
  if (failed) throw new ServerFault(FAILED);
}

/** For a signed-in person whose address is proven (never one merely claimed): takes over the blocks remembered for it. Throws when
 * it cannot be read, so nothing goes ahead on an unread block. */
export async function applyRememberedBlocks(personId: string, provenAddress: string): Promise<void> {
  // Nothing remembered anywhere, the usual case: one read, and the key is not needed.
  const { data, error } = await db().from("organisation_blocks").select("organisation_id").not("address_hash", "is", null).limit(1);
  if (error) throw new ServerFault(FAILED);
  if (!data.length) return;
  const { error: failed } = await db().rpc("apply_remembered_organisation_blocks", { p_person: personId, p_address_hash: await addressHash(provenAddress) });
  if (failed) throw new ServerFault(FAILED);
}
