// What a paid eval run spends (ticket #1497; GLOSSARY: Metric): the tokens the model reports, kept apart by kind
// because each has its own price, an estimate in US dollars, and the cap that stops a run. Pure.

/** Tokens by kind, and their estimated price in US dollars (null when the model's price is not known here). */
export type Usage = { input: number; output: number; cacheWrite: number; cacheRead: number; cost: number | null };
/** The usage fields of one answer of the Messages API. */
export type Reported = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };

// US dollars per million tokens, from the claude-api reference of 2026-11-03. A prompt over 100,000 tokens has a
// second rate. Writing the 5-minute cache costs 1.25 times the input price, reading it a tenth of it.
const PRICES: Record<string, { limit: number; /** Cache read price as a share of the input price (default 0.1). */ read?: number; below: [input: number, output: number]; above: [input: number, output: number] }> = {
  "claude-haiku-5-5": { limit: 100_000, below: [0.1, 0.5], above: [0.5, 2.5] },
  // Sonnet: $2 input, $10 output per million tokens, one rate; cache reads are $0.10, so 0.05 of the input price
  // (source: the claude-api reference model table, checked 2026-12-15).
  "claude-sonnet-5-5": { limit: 10_000_000, read: 0.05, below: [2, 10], above: [2, 10] },
};
/** Where the prices come from, for the report. */
export const PRICE_NOTE = "Estimated from list prices in the claude-api reference of 2026-11-03 (claude-haiku-5-5: $0.10 input and $0.50 output per million tokens, five times that for a prompt over 100,000 tokens; cache write 1.25 times, cache read 0.1 times the input price). The bill is what counts.";

/** No tokens yet. */
export const noUsage = (): Usage => ({ input: 0, output: 0, cacheWrite: 0, cacheRead: 0, cost: 0 });

/** The usage of one answer of `model`. */
export function usageOf(model: string, r: Reported): Usage {
  const [input, output, cacheWrite, cacheRead] = [r.input_tokens, r.output_tokens, r.cache_creation_input_tokens ?? 0, r.cache_read_input_tokens ?? 0];
  const price = PRICES[model];
  if (!price) return { input, output, cacheWrite, cacheRead, cost: null };
  const [perInput, perOutput] = input + cacheWrite + cacheRead > price.limit ? price.above : price.below;
  const cost = (perInput * (input + 1.25 * cacheWrite + (price.read ?? 0.1) * cacheRead) + perOutput * output) / 1_000_000;
  return { input, output, cacheWrite, cacheRead, cost };
}

/** Two usages together; an unknown price stays unknown. */
export const addUsage = (a: Usage, b: Usage): Usage => ({
  input: a.input + b.input, output: a.output + b.output, cacheWrite: a.cacheWrite + b.cacheWrite, cacheRead: a.cacheRead + b.cacheRead,
  cost: a.cost === null || b.cost === null ? null : a.cost + b.cost,
});

/** Every token, cached ones too: what the cap counts. */
export const totalTokens = (u: Usage) => u.input + u.output + u.cacheWrite + u.cacheRead;
