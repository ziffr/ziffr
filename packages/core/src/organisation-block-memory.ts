// What is kept of an Organisation Block when the blocked person's account is deleted (GLOSSARY: Organisation Block; spec 0114), so
// it applies again to a later account with the same address. Only keyed hashes are kept, of the proven address and of the
// provider's id of the account. The hash key is its own
// random key, so changing the Installation's secrets never stops a block from matching; it is stored sealed with ZIFFR_SECRETS_KEY
// (in clear on an Installation without one) and sealed again when that key changes. Nothing here answers a question about an
// address: both calls act on a person the database or the sign-in service named.
import { createHmac, randomBytes } from "node:crypto";
import { db } from "./db";
import { provenEmail } from "./proven-email";
import { openSecretRotating, sealSecret, secretsKey } from "./secrets";
import { ServerFault } from "./server-fault";

const FAILED = "Ziffr could not check this account. Try again in a moment.";
const CONTEXT = "organisation-block-address-key";
const CLEAR = "clear:";

const readStored = () => db().from("organisation_block_key").select("stored").abortSignal(new AbortController().signal).maybeSingle();

/** The stored key opened, and whether it still has to be sealed under the current secrets key; null when it does not open. */
const openStored = (stored: string) =>
  stored.startsWith(CLEAR) ? { plain: stored.slice(CLEAR.length), stale: secretsKey() !== null } : openSecretRotating(stored, CONTEXT);

/** The hash key, made on first use. Sealing again under a new secrets key happens here; a key that does not open fails closed. */
async function addressKey(): Promise<Buffer> {
  const wrap = (hex: string) => (secretsKey() ? sealSecret(hex, CONTEXT) : CLEAR + hex);
  let { data, error } = await readStored();
  if (!error && !data) {
    // Two first uses at once: one insert wins and both read that one.
    await db().from("organisation_block_key").upsert({ id: 1, stored: wrap(randomBytes(32).toString("hex")) }, { onConflict: "id", ignoreDuplicates: true });
    ({ data, error } = await readStored());
  }
  if (error || !data) throw new ServerFault(FAILED);
  const stored = data.stored as string;
  const opened = openStored(stored);
  if (!opened) throw new ServerFault(FAILED);
  // A failure leaves the old form, which still opens: sign-in goes on with it, the key job reads it back and reports it.
  if (opened.stale) await db().from("organisation_block_key").update({ stored: wrap(opened.plain) }).eq("id", 1).eq("stored", stored);
  return Buffer.from(opened.plain, "hex");
}

/** A way of signing in of an account, as the sign-in service lists it. */
export type SignInIdentity = { provider: string; id?: string; identity_data?: { sub?: unknown } | null };

/** What a later sign-in can prove again: the proven address, normalised as sign-in does it, and each provider's own id of the
 * account (the only thing to match for a provider that does not prove the address). The email link's id is the account itself. */
async function matchHashes(addresses: (string | null)[], identities: SignInIdentity[]): Promise<string[]> {
  const values = [...new Set(addresses.flatMap((a) => (a ? [a.trim().toLowerCase()] : [])))];
  for (const i of identities) {
    const subject = String(i.identity_data?.sub ?? i.id ?? "");
    if (i.provider !== "email" && subject) values.push(`identity:${i.provider}:${subject}`);
  }
  if (!values.length) return [];
  const key = await addressKey();
  return values.map((v) => createHmac("sha256", key).update(v).digest("hex"));
}

/** For the key job, after ZIFFR_SECRETS_KEY changed: seals the hash key under the current one, so the previous can be dropped. */
export async function rewrapOrganisationBlockKey(): Promise<void> {
  const { data, error } = await db().from("organisation_block_key").select("id").limit(1);
  if (error) throw new ServerFault(FAILED);
  if (!data.length) return;
  await addressKey();
  const { data: now, error: unread } = await readStored();
  if (unread || !now || openStored(now.stored as string)?.stale !== false) throw new ServerFault("The key of the Organisation Blocks could not be sealed again.");
}

/** Before an account is deleted, by any path: adds to each of the person's Organisation Blocks what matches their next
 * sign-in, and their name, so the Admins keep seeing it even when nothing can be matched. Throws when it cannot, so the deletion
 * does not go ahead (the database refuses it too). */
export async function rememberBlocks(personId: string): Promise<void> {
  const { data, error } = await db().from("organisation_blocks").select("organisation_id").eq("person_id", personId).limit(1);
  if (error) throw new ServerFault(FAILED);
  if (!data.length) return;
  const { data: who, error: unread } = await db().from("profiles").select("email, auth_user_id").eq("id", personId).maybeSingle();
  if (unread) throw new ServerFault(FAILED);
  const found = who?.auth_user_id ? await db().auth.admin.getUserById(who.auth_user_id as string) : null;
  if (found?.error && found.error.status !== 404) throw new ServerFault(FAILED);
  const account = found?.data.user ?? null;
  // Both: the two can differ, and an account whose address another profile already held keeps none on its own.
  const addresses = [(who?.email as string | null) ?? null, account ? provenEmail(account) : null];
  const { error: failed } = await db().rpc("remember_organisation_blocks", { p_person: personId, p_hashes: await matchHashes(addresses, account?.identities ?? []) });
  if (failed) throw new ServerFault(FAILED);
}

/** For a signed-in account: gives it the blocks remembered for its proven address (never one merely claimed) or for one of its
 * providers' ids. Throws when it cannot be read, so nothing goes ahead on an unread block. */
export async function applyRememberedBlocks(personId: string, provenAddress: string | null, identities: SignInIdentity[] = []): Promise<void> {
  // Nothing remembered anywhere, the usual case: one read, and the key is not needed.
  const { data, error } = await db().from("organisation_blocks").select("organisation_id").not("match_hashes", "is", null).limit(1);
  if (error) throw new ServerFault(FAILED);
  if (!data.length) return;
  const hashes = await matchHashes([provenAddress], identities);
  if (!hashes.length) return;
  const { error: failed } = await db().rpc("apply_remembered_organisation_blocks", { p_person: personId, p_hashes: hashes });
  if (failed) throw new ServerFault(FAILED);
}
