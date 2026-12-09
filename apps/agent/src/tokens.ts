// An offline token estimate (characters divided by 2.8, measured against the token-count API on 2026-12-09) for tests and the build's quick check; the exact count comes from
// the token-count API (spec 0099 ticket 1).

/** Rough token count of a text, rounded up. These docs (markdown, tables, product terms) average about 2.8 characters a token. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 2.8);
}

/** The most tokens the digest may have: above it Haiku bills at its higher long-prompt rate. */
export const DIGEST_MAX_TOKENS = 100_000;
/** The size the digest aims for, in tokens. */
export const DIGEST_TARGET_TOKENS = { min: 30_000, max: 70_000 } as const;
