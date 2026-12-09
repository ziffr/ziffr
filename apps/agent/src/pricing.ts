// What a model call costs, computed from the API's own `usage` (spec 0099: cost log). Prices are per million tokens in US
// dollars and are assumptions to check against the price list: cache writes 1.25x and reads 0.1x of the input price.

/** The only model the agent uses; it never escalates to a bigger one. */
export const MODEL = "claude-haiku-5-5";

/** The usage fields of a Messages response that cost money. */
export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

const PER_MTOK = { input: 0.1, output: 0.5, longFactor: 5, longAbove: 100_000, cacheWrite: 1.25, cacheRead: 0.1 } as const;

/** Dollars for one call. A prompt above 100k tokens (all input kinds together) bills at five times the rates. */
export function costUsd(u: Usage): number {
  const write = u.cache_creation_input_tokens ?? 0;
  const read = u.cache_read_input_tokens ?? 0;
  const prompt = u.input_tokens + write + read;
  const f = prompt > PER_MTOK.longAbove ? PER_MTOK.longFactor : 1;
  const inRate = PER_MTOK.input * f;
  return (u.input_tokens * inRate + write * inRate * PER_MTOK.cacheWrite + read * inRate * PER_MTOK.cacheRead + u.output_tokens * PER_MTOK.output * f) / 1e6;
}

/** Tokens that count against a session's cap. The digest (about 69k tokens) is shared by all visitors: whether a visitor's turn reads it
 * from the cache or has to write it because the cache went cold (5 minutes idle, a restart) is luck, not the visitor's doing, so both
 * weigh a tenth. Real money is limited by the global daily cap, which uses the true prices. */
export function cappedTokens(u: Usage): number {
  return u.input_tokens + u.output_tokens + Math.ceil(((u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)) / 10);
}
