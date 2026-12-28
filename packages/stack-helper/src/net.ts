// How the stack helper reaches a stack (spec 0142, ticket #3812): https, or plain http to this machine only, no
// redirects, a time limit and a size limit. Claiming a Feed (ticket #3811) goes through the same door.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const MAX_BYTES = 10 * 1024 * 1024;

/** The address without a trailing slash, when a key may be sent there: https, or http to this machine. */
export function safeBaseUrl(address: string): string {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new Error("An address in the helper's settings is not a web address.");
  }
  const local = url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !local) throw new Error(`${url.host}: use https (plain http only to this machine).`);
  if (url.username || url.password || url.search || url.hash) throw new Error(`${url.host}: an address holds no sign-in, query or fragment.`);
  return url.href.replace(/\/+$/, "");
}

/** One request that follows no redirect; answers the status and the text, never the request's headers. */
export async function send(url: string, init: { method: string; headers: Record<string, string>; body?: string }): Promise<{ status: number; text: string; retryAfter?: number }> {
  const host = new URL(url).host;
  let response: Response;
  try {
    response = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new Error(`Could not reach ${host}.`);
  }
  if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
    throw new Error(`${host} answered with a redirect, which the helper never follows. Put the final address in its settings.`);
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of (response.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error(`${host} answered with more than the helper reads.`);
    chunks.push(chunk);
  }
  const wait = Number(response.headers.get("retry-after") ?? NaN);
  return { status: response.status, text: Buffer.concat(chunks).toString("utf8"), ...(Number.isFinite(wait) && wait >= 0 ? { retryAfter: wait } : {}) };
}
