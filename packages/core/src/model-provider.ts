// The providers a Workspace's Model Key may belong to, and the one test call made when a key is saved (spec 0119, "The key";
// GLOSSARY: Ask Ziffr, Model Key). Security: the address of each provider is a CONSTANT in this file. There is no field for a base
// address, no proxy setting, and a redirect is never followed, so a key cannot be used to make Ziffr call an address a person
// chose (server-side request forgery). The key's shape is checked against the provider's own format before any call. Nothing
// from the provider's answer leaves this file except one of four outcomes; its body is never returned, shown or stored.
import { refuseWayOutInShowcaseOnly } from "./showcase-switch";

/** The providers Ziffr knows, fixed in code. Anthropic first; OpenAI is a later ticket. */
export const MODEL_PROVIDERS = {
  anthropic: {
    name: "Anthropic",
    /** The only address ever called for this provider. */
    address: "https://api.anthropic.com/v1/messages",
    /** The provider's own format of a key. */
    shape: /^sk-ant-[A-Za-z0-9_-]{20,300}$/,
    /** The cheapest model, for the test call only. */
    testModel: "claude-haiku-4-5",
  },
} as const;

/** A provider's id. */
export type ModelProviderId = keyof typeof MODEL_PROVIDERS;

/** Whether a value is a provider Ziffr knows. */
export const isModelProvider = (v: unknown): v is ModelProviderId => typeof v === "string" && Object.prototype.hasOwnProperty.call(MODEL_PROVIDERS, v);

/** Whether a key has the provider's own format (checked before any call, and so before anything is sent). */
export const keyHasShape = (provider: ModelProviderId, key: string): boolean => MODEL_PROVIDERS[provider].shape.test(key);

/** The words said for each way the test call can fail; none of them holds any text of the provider's. */
export const MODEL_KEY_WORDS = {
  refused: "Your provider refused this key.",
  no_credit: "Your provider says this account is out of credit.",
  unavailable: "Your provider is slow right now; try again in a minute.",
  shape: "That does not look like a key from your provider. Copy it again from your provider's page for keys.",
} as const;

/** What the test call found. */
export type ModelKeyTest = { result: "ok" } | { result: "refused" | "no_credit" | "unavailable" };

/** The part of `fetch` the call uses: tests hand in a fake, so no real network call is ever made in a test. */
export type ModelFetch = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string; redirect: "manual"; signal: AbortSignal }) => Promise<{ status: number; text(): Promise<string> }>;

const ADDRESSES: ReadonlySet<string> = new Set(Object.values(MODEL_PROVIDERS).map((p) => p.address));

/** THE one place a request to a provider is made: refuses any address that is not a provider's constant, follows no redirect and
 * gives up after 15 seconds. Everything that talks to a provider goes through here. */
export async function providerRequest(url: string, init: Omit<Parameters<ModelFetch>[1], "redirect" | "signal" | "method">, fetchImpl: ModelFetch = fetch as unknown as ModelFetch) {
  if (!ADDRESSES.has(url)) throw new Error("That is not an address of a provider Ziffr knows.");
  refuseWayOutInShowcaseOnly();
  return fetchImpl(url, { ...init, method: "POST", redirect: "manual", signal: AbortSignal.timeout(15_000) });
}

/** Tests a key with ONE minimal call (one token out). The body of the answer is read only to tell "no credit" from "refused", in
 * memory, and never returned. A redirect, a timeout, a network failure or any other status is "unavailable". */
export async function testModelKey(provider: ModelProviderId, key: string, fetchImpl?: ModelFetch): Promise<ModelKeyTest> {
  if (!keyHasShape(provider, key)) return { result: "refused" };
  const p = MODEL_PROVIDERS[provider];
  try {
    const res = await providerRequest(p.address, {
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: p.testModel, max_tokens: 1, messages: [{ role: "user", content: "Hi" }] }),
    }, fetchImpl);
    if (res.status >= 200 && res.status < 300) return { result: "ok" };
    if (res.status === 401 || res.status === 403) return { result: "refused" };
    if (res.status === 402) return { result: "no_credit" };
    if (res.status === 400) {
      const text = (await res.text().catch(() => "")).slice(0, 2000);
      return /credit balance/i.test(text) ? { result: "no_credit" } : { result: "unavailable" };
    }
    return { result: "unavailable" };
  } catch {
    return { result: "unavailable" };
  }
}
