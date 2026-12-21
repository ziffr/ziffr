// The recovery codes of the Second Factor (spec 0084 ticket B4; GLOSSARY: Second Factor, Installation Admin): how a code is
// made, typed and kept. No database. A code has 12 characters from a 31-letter alphabet without the look-alikes (about 59
// random bits), so it cannot be guessed within the attempt limits; only a slow salted hash of it is ever stored.
import { randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";

/** Codes a person is given at once. */
export const RECOVERY_CODE_COUNT = 10;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const LENGTH = 12;

/** One new code in three groups of four, for people to write down. */
export function newRecoveryCode(): string {
  const chars = Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return chars.match(/.{4}/g)!.join("-");
}

/** A code as people type it (any case, with or without dashes or spaces): the 12 characters, or null for anything else. */
export function recoveryCodeShape(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 40) return null;
  const plain = raw.toUpperCase().replace(/[\s-]/g, "");
  return plain.length === LENGTH && [...plain].every((c) => ALPHABET.includes(c)) ? plain : null;
}

/** The stored form of a code: "salt:hash" in hex, made with scrypt and a salt of its own. */
export function hashRecoveryCode(plain: string, salt: Buffer = randomBytes(16)): string {
  return `${salt.toString("hex")}:${scryptSync(plain, salt, 32).toString("hex")}`;
}

/** Whether the typed code (already in its plain shape) is the one `stored` came from; compared in constant time. */
export function recoveryCodeMatches(plain: string, stored: string): boolean {
  const [salt, hash] = String(stored).split(":");
  if (!salt || !hash || !/^[0-9a-f]+$/.test(salt) || !/^[0-9a-f]{64}$/.test(hash)) return false;
  return timingSafeEqual(scryptSync(plain, Buffer.from(salt, "hex"), 32), Buffer.from(hash, "hex"));
}
