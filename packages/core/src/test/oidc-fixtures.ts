// Test double for GitHub's token service (no network): a locally made RSA key, a key set served by a fake fetch, and a signer for
// tokens with the claims of a Actions job. Used by the Showcase CI exchange tests. The keys are made fresh in every run, never stored.
import { createSign, generateKeyPairSync, type KeyObject } from "node:crypto";

export const AUDIENCE = "https://showcase.example.test";
export const ISSUER = "https://token.actions.githubusercontent.com";

const b64 = (v: unknown) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");

/** A fresh RSA key pair with its key set entry. */
export function makeKey(kid: string) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };
  return { kid, publicKey, privateKey, jwk };
}
export type TestKey = ReturnType<typeof makeKey>;

/** The claims of a push to main from the repository the tests trust; each can be replaced. */
export function claims(now: number, over: Record<string, unknown> = {}) {
  const s = Math.floor(now / 1000);
  return {
    iss: ISSUER, aud: AUDIENCE, iat: s, nbf: s, exp: s + 300, jti: `jti-${Math.random().toString(36).slice(2)}`,
    repository: "acme/site", repository_id: "1001", repository_owner_id: "2002", ref: "refs/heads/main", ref_type: "branch", event_name: "push",
    job_workflow_ref: "acme/site/.github/workflows/showcase.yml@refs/heads/main", sha: "a".repeat(40), actor: "octo-cat", run_id: "555", run_attempt: "1", ...over,
  };
}

/** Signs a token. `header` and `signWith` let a test forge the header or sign with another key. */
export function sign(key: TestKey, payload: Record<string, unknown>, header: Record<string, unknown> = {}, signWith?: KeyObject): string {
  const head = b64({ alg: "RS256", typ: "JWT", kid: key.kid, ...header });
  const body = b64(payload);
  const sig = createSign("sha256").update(`${head}.${body}`).sign(signWith ?? key.privateKey).toString("base64url");
  return `${head}.${body}.${sig}`;
}

/** A fetch that serves a key set, counting calls; `status` and `body` can be forced to fail. */
export function fakeJwks(keys: TestKey[], opt: { status?: number; body?: string; fail?: boolean } = {}) {
  const calls: string[] = [];
  const fetchImpl = (async (url: string | URL | Request) => {
    calls.push(String(url));
    if (opt.fail) throw new Error("offline");
    return new Response(opt.body ?? JSON.stringify({ keys: keys.map((k) => k.jwk) }), { status: opt.status ?? 200 });
  }) as typeof fetch;
  return { fetchImpl, calls };
}
