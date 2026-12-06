// The public keys that sign Licenses (spec 0087 D4; GLOSSARY: License). Compiled into the image; the verifier is offline.
// Kept in a module of its own so a test can swap it (vi.mock) and so there is NO setter: a function that could replace the list
// at run time would be an off-switch. The one entry is the production key k1-2026-12; its private half is held in the owner's
// Infisical and never in this repository. Never put a test key here.
import type { LicensePublicKey } from "./license-format";

/** The keys a License may be signed with: id, raw Ed25519 public key (base64url) and the last time it may sign (unix seconds). */
export const LICENSE_KEYS: readonly LicensePublicKey[] = [
  { kid: "k1-2026-12", publicKey: "mg8DSlFyi_GH_gzTm-DZIKuSar7YCgNsN4qogsheff4", notAfter: 1896566400 },
];

/** Key ids that are no longer trusted, even if a License names them. */
export const REVOKED_KIDS: readonly string[] = [];
