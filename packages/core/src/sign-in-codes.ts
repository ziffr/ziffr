// The Sign-in Code (GLOSSARY): Ziffr makes it for a sign-in email and keeps what it stands for. A row holds a hash of
// the address, an HMAC of address and code, and the sign-in service's token for the link, sealed: the code itself is in
// the email only. Takes no Actor, since nobody is signed in yet; no browser may read or write the table.
import { createHash, createHmac, hkdfSync, randomInt } from "node:crypto";
import { db } from "./db";
import { openSecret, sealSecret, secretsKey } from "./secrets";

/** How long a code works, the same as the link beside it (GOTRUE_MAILER_OTP_EXP). */
export const CODE_LIFETIME_SECONDS = 3600;

/** The kinds of sign-in the sign-in screen takes a code for. */
export type CodeKind = "magiclink" | "signup" | "recovery";

/** The key an address's code is kept under; erasing a person removes the row under theirs. */
export const signInCodeKey = (address: string) => createHash("sha256").update(`ziffr-sign-in-code:${address.trim().toLowerCase()}`).digest("hex");

/** A key for one use, from the first server secret there is; the service key is always there, so nothing new is set up. */
function key(use: "mac" | "seal"): Buffer {
  const own = secretsKey();
  const root = own ?? [process.env.ZIFFR_JOB_SECRET, process.env.SUPABASE_SERVICE_ROLE_KEY].find((s) => s && s.length >= 32);
  if (!root) throw new Error("No server secret to protect the Sign-in Code with.");
  return Buffer.from(hkdfSync("sha256", root, Buffer.alloc(0), `ziffr-sign-in-code-${use}`, 32));
}

const codeMac = (address: string, code: string) => createHmac("sha256", key("mac")).update(`${address.trim().toLowerCase()}\0${code}`).digest("hex");

/** Makes the code for the sign-in email about to go to this address; it replaces any code made for it before. */
export async function issueSignInCode(address: string, token: string, kind: CodeKind): Promise<string> {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const row = signInCodeKey(address);
  const { error: stale } = await db().from("sign_in_codes").delete().lt("expires_at", new Date().toISOString());
  const { error } = await db().from("sign_in_codes").upsert({
    address_key: row,
    code_mac: codeMac(address, code),
    token_sealed: sealSecret(token, `sign-in-code:${row}`, key("seal")),
    kind,
    expires_at: new Date(Date.now() + CODE_LIFETIME_SECONDS * 1000).toISOString(),
  });
  if (stale || error) throw new Error("The Sign-in Code could not be kept.");
  return code;
}

/** Takes the code, once: what it stands for, or null for a wrong, used, old or unknown one. The match and the removal
 * are one statement, so of two tries at once only one gets it. Count the try (claimSignInCodeTry) before calling. */
export async function takeSignInCode(address: string, code: string): Promise<{ tokenHash: string; type: CodeKind } | null> {
  const row = signInCodeKey(address);
  const { data, error } = await db().from("sign_in_codes").delete()
    .eq("address_key", row).eq("code_mac", codeMac(address, code)).gt("expires_at", new Date().toISOString())
    .select("token_sealed, kind").maybeSingle();
  if (error) throw new Error("Sign-in is not available right now. Try again in a minute.");
  if (!data) return null;
  const tokenHash = openSecret(data.token_sealed as string, `sign-in-code:${row}`, key("seal"));
  return tokenHash ? { tokenHash, type: data.kind as CodeKind } : null;
}
