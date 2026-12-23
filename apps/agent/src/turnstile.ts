// Verifies a Cloudflare Turnstile answer with the siteverify endpoint (spec 0099, layer 1). The secret and the URL come from
// the environment; tests use Cloudflare's documented always-pass and always-fail test secrets, never a real one.

/** The action the website widget sets when it renders Turnstile. */
const TURNSTILE_ACTION = "agent-chat";

/** True when Turnstile says the visitor passed. Any error, timeout or odd answer counts as a fail. */
export async function verifyTurnstile(
  token: unknown, ip: string | null, cfg: { turnstileSecret: string; turnstileVerifyUrl: string; turnstileHostnames: readonly string[] }, fetchFn: typeof fetch = fetch, action: string = TURNSTILE_ACTION,
): Promise<boolean> {
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return false;
  const body = new URLSearchParams({ secret: cfg.turnstileSecret, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetchFn(cfg.turnstileVerifyUrl, { method: "POST", body, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return false;
    const json = (await res.json()) as { success?: unknown; hostname?: unknown; action?: unknown };
    // A token made on another site or for another purpose is refused like an invalid one.
    return json.success === true && typeof json.hostname === "string" && cfg.turnstileHostnames.includes(json.hostname.toLowerCase()) && json.action === action;
  } catch {
    return false;
  }
}
