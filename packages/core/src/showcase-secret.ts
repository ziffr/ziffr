// Showcase secrets (GLOSSARY: Showcase Visit, Showcase Partner): the one way a one-time link's token and a session's secret are made,
// shaped and hashed, shared by the made-up person's visit (showcase-visit.ts) and a Partner's sign-in (showcase-partner-signin.ts).
// Each is 256 random bits, so a plain SHA-256 is the whole of keeping it: there is nothing to guess.
import { createHash, randomBytes } from "node:crypto";

/** What a secret looks like: 32 random bytes, base64url. Anything else is refused before it reaches the database. */
const SECRET = /^[A-Za-z0-9_-]{43}$/;

/** Whether a value has the shape of a link's token or a session's secret, so a cookie or an address can be turned away early. */
export const looksLikeShowcaseSecret = (v: unknown): v is string => typeof v === "string" && SECRET.test(v);

/** The hash a secret is kept as. */
export const hashShowcaseSecret = (secret: string): string => createHash("sha256").update(secret).digest("hex");

/** A new random secret, shown once and kept only as a hash. */
export const newShowcaseSecret = (): string => randomBytes(32).toString("base64url");
