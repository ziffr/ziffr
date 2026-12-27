// The public keys that sign Unlock Codes (GLOSSARY: Unlock Code). Compiled into the release; checking is offline. A module
// of its own, with NO setter, so only a test can swap it (vi.mock): a function that replaced the list at run time would
// lift every lock. The private halves are never in this repository. Never put a test key here.

/** One key a code may name: its id and the raw Ed25519 public key (base64url). */
export type UnlockPublicKey = { kid: string; publicKey: string };

/** The keys an Unlock Code may be signed with. Rotate by adding an entry; remove one to stop trusting it. */
export const UNLOCK_KEYS: readonly UnlockPublicKey[] = [
  { kid: "k1", publicKey: "zuyeBTZZljgn1D_dZBLZjiQo4RV9hQ-ukCpOLeZJ7XM" }, // gitleaks:allow (public key)
];
