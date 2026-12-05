// The public keys that sign Licenses (spec 0087 D4; GLOSSARY: License). Compiled into the image; the verifier is offline.
// Kept in a module of its own so a test can swap it (vi.mock) and so there is NO setter: a function that could replace the list
// at run time would be an off-switch. The production list stays EMPTY until the signer exists (spec 0087 ticket 5); with no key
// no file verifies, so no License is ever "installed" by accident. Never put a test key here.
import type { LicensePublicKey } from "./license-format";

/** The keys a License may be signed with: id, raw Ed25519 public key (base64url) and the last time it may sign (unix seconds). */
export const LICENSE_KEYS: readonly LicensePublicKey[] = [];

/** Key ids that are no longer trusted, even if a License names them. */
export const REVOKED_KIDS: readonly string[] = [];
