// The secret of a View Link or an Invitation (GLOSSARY: View Link, Invitation): only its SHA-256 is stored, as for a
// Calendar Link, so a copy of the database cannot be used to open a link. The address is shown once, when it is made;
// every lookup hashes what the visitor sent and compares hashes, never the secret itself.
import { createHash } from "node:crypto";

/** The hex SHA-256 of a link's secret, as stored in `token_hash` (the database's own `sha256` gives the same text). */
export const hashToken = (token: string): string => createHash("sha256").update(String(token)).digest("hex");
