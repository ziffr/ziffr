// What is kept of an Organisation Block when the blocked person's account is deleted (GLOSSARY: Organisation Block; spec 0114), so
// it applies again to a later account with the same address. Only a keyed hash of the address is kept, under a key that stays in the
// application. Nothing here answers a question about an address: both calls act on a person the database or the sign-in service named.
import { createHmac } from "node:crypto";
import { db } from "./db";
import { provenSignInAddress } from "./proven-email";
import { previousSecretsKey, secretsKey } from "./secrets";
import { ServerFault } from "./server-fault";

const FAILED = "Ziffr could not check this account. Try again in a moment.";

/** The hashes an address may be remembered under, the one to write first: the current secrets key, the one being retired, and the
 * service key, which an Installation without a secrets key used (and may have used before it set one). Same normalisation as sign-in. */
function hashes(address: string): string[] {
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bases = [secretsKey(), previousSecretsKey(), service ? Buffer.from(service, "utf8") : null].filter((b) => b !== null);
  if (!bases.length) throw new ServerFault(FAILED);
  return bases.map((base) => {
    const key = createHmac("sha256", base).update("ziffr-organisation-block-address").digest();
    return createHmac("sha256", key).update(address.trim().toLowerCase()).digest("hex");
  });
}

/** Before an account is erased: stamps each of the person's Organisation Blocks with the hash of their address and their name. */
export async function rememberBlocks(personId: string, profileAddress: string | null): Promise<void> {
  const { data, error } = await db().from("organisation_blocks").select("organisation_id").eq("person_id", personId).limit(1);
  if (error) throw new ServerFault(FAILED);
  if (!data.length) return;
  // An account whose address another profile already held keeps none on its own; the sign-in service still has it.
  const address = profileAddress ?? (await provenSignInAddress(personId));
  if (!address) return;
  const { error: failed } = await db().rpc("remember_organisation_blocks", { p_person: personId, p_address_hash: hashes(address)[0] });
  if (failed) throw new ServerFault(FAILED);
}

/** For a signed-in person whose address is proven (never one merely claimed): takes over the blocks remembered for it. Throws when
 * it cannot be read, so nothing goes ahead on an unread block. */
export async function applyRememberedBlocks(personId: string, provenAddress: string): Promise<void> {
  const { error } = await db().rpc("apply_remembered_organisation_blocks", { p_person: personId, p_address_hashes: hashes(provenAddress) });
  if (error) throw new ServerFault(FAILED);
}
