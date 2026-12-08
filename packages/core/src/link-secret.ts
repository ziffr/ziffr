// The secret in an address a program fetches (GLOSSARY: Import Link, Spreadsheet Link): made at run time, shown once,
// and only its SHA-256 is stored, so a copy of the database opens nothing.
import { createHash, randomBytes } from "node:crypto";

/** A fresh secret: 32 random bytes, base64url. */
export const newSecret = (): string => randomBytes(32).toString("base64url");

/** Whether it has a secret's shape (43 characters of base64url): anything else is refused before the database. */
export const isSecret = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{43}$/.test(s);

/** The hash a secret is stored and looked up by. */
export const secretHash = (secret: string): string => createHash("sha256").update(secret, "utf8").digest("hex");
