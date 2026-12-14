// The GitHub ID token check and its match with a Showcase Trust (spec 0102 ticket 8b), against a local key set: no network.
import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { githubKey, JWKS_MAX_BYTES, resetGithubKeysCache } from "./showcase-oidc-keys";
import { mismatchWithTrust, MAX_TOKEN_CHARS, TokenRejected, verifyGithubToken } from "./showcase-oidc-token";
import { AUDIENCE, claims, fakeJwks, makeKey, sign } from "./test/oidc-fixtures";

const key = makeKey("kid-one");
const NOW = Date.UTC(2027, 0, 5, 12, 0, 0);
const trust = { repositoryId: 1001, ownerId: 2002, refs: ["refs/heads/main"], workflow: ".github/workflows/showcase.yml@refs/heads/main", environment: null };
const keyFor = async (kid: string) => (kid === key.kid ? key.publicKey : null);
const check = (token: unknown, now = NOW) => verifyGithubToken(token, { audience: AUDIENCE, keyFor, now });
const reason = async (token: unknown, now = NOW) => check(token, now).then(() => "accepted", (e) => (e instanceof TokenRejected ? e.reason : "other"));
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

describe("verifyGithubToken", () => {
  it("accepts a good token and reads the numeric ids", async () => {
    const c = await check(sign(key, claims(NOW)));
    expect(c).toMatchObject({ repositoryId: 1001, ownerId: 2002, repository: "acme/site", ref: "refs/heads/main", runId: "555" });
  });
  it("refuses an expired token, but allows a little clock skew", async () => {
    expect(await reason(sign(key, claims(NOW, { exp: Math.floor(NOW / 1000) - 120 })))).toBe("exp");
    expect(await reason(sign(key, claims(NOW, { iat: Math.floor(NOW / 1000) - 400, exp: Math.floor(NOW / 1000) - 30 })))).toBe("accepted");
  });
  it("refuses a token not yet valid, and one that lives too long", async () => {
    expect(await reason(sign(key, claims(NOW, { nbf: Math.floor(NOW / 1000) + 600 })))).toBe("nbf");
    expect(await reason(sign(key, claims(NOW, { exp: Math.floor(NOW / 1000) + 86400 })))).toBe("exp");
  });
  it("refuses another audience or issuer", async () => {
    expect(await reason(sign(key, claims(NOW, { aud: "https://other.example.test" })))).toBe("aud");
    expect(await reason(sign(key, claims(NOW, { iss: "https://evil.example.test" })))).toBe("iss");
  });
  it("refuses alg none, HS256 made with the public key, and an unknown algorithm", async () => {
    const payload = b64(claims(NOW));
    expect(await reason(`${b64({ alg: "none", kid: key.kid })}.${payload}.`)).toBe("shape");
    expect(await reason(`${b64({ alg: "none", kid: key.kid })}.${payload}.AAAA`)).toBe("alg");
    const head = b64({ alg: "HS256", kid: key.kid });
    const secret = key.publicKey.export({ type: "spki", format: "pem" });
    const mac = createHmac("sha256", secret).update(`${head}.${payload}`).digest("base64url");
    expect(await reason(`${head}.${payload}.${mac}`)).toBe("alg");
    expect(await reason(sign(key, claims(NOW), { alg: "ES256" }))).toBe("alg");
  });
  it("refuses an unknown key id, a bad signature and a header that points elsewhere", async () => {
    expect(await reason(sign(key, claims(NOW), { kid: "kid-unknown" }))).toBe("kid");
    const other = makeKey("kid-one");
    expect(await reason(sign(key, claims(NOW), {}, other.privateKey))).toBe("signature");
    expect(await reason(sign(key, claims(NOW), { crit: ["x"] }))).toBe("alg");
    expect(await reason(sign(key, claims(NOW), { kid: 5 }))).toBe("kid");
  });
  it("refuses an oversized token and things that are not tokens", async () => {
    expect(await reason("a".repeat(MAX_TOKEN_CHARS + 1))).toBe("size");
    for (const t of [undefined, 5, "", "a.b", "a.b.c.d", { x: 1 }, "!!.!!.!!"]) expect(await reason(t)).toMatch(/size|shape/);
  });
  it("refuses claims of the wrong type", async () => {
    expect(await reason(sign(key, claims(NOW, { repository_id: 1001 })))).toBe("repository_id");
    expect(await reason(sign(key, claims(NOW, { repository_id: "10x" })))).toBe("repository_id");
    expect(await reason(sign(key, claims(NOW, { jti: "" })))).toBe("jti");
    expect(await reason(sign(key, claims(NOW, { exp: "soon" })))).toBe("exp");
  });
  it("never puts the token in its message", async () => {
    const t = sign(key, claims(NOW, { aud: "x" }));
    const e = (await check(t).catch((x: unknown) => x)) as Error;
    expect(e.message).toBe("The token is not accepted.");
    expect(e.message).not.toContain(t.slice(0, 20));
  });
});

describe("mismatchWithTrust", () => {
  const good = async (over: Record<string, unknown> = {}) => check(sign(key, claims(NOW, over)));
  it("matches the right repository, branch and workflow", async () => expect(mismatchWithTrust(await good(), trust)).toBeNull());
  it("matches by number: a renamed repository still matches, a new one under the old name does not", async () => {
    const renamed = { repository: "acme/site-renamed", job_workflow_ref: "acme/site-renamed/.github/workflows/showcase.yml@refs/heads/main" };
    expect(mismatchWithTrust(await good(renamed), trust)).toBeNull();
    expect(mismatchWithTrust(await good({ repository_id: "9999" }), trust)).toBe("repository_id");
    expect(mismatchWithTrust(await good({ repository_owner_id: "9999" }), trust)).toBe("repository_owner_id");
  });
  it("refuses another branch, even for a workflow that is the right file", async () => {
    expect(mismatchWithTrust(await good({ ref: "refs/heads/dev" }), trust)).toBe("ref");
    expect(mismatchWithTrust(await good({ ref: "refs/tags/v1", ref_type: "tag" }), trust)).toBe("ref");
    const edited = { job_workflow_ref: "acme/site/.github/workflows/showcase.yml@refs/heads/dev" };
    expect(mismatchWithTrust(await good(edited), trust)).toBe("job_workflow_ref");
  });
  it("refuses another workflow file and a reusable workflow of another repository", async () => {
    expect(mismatchWithTrust(await good({ job_workflow_ref: "acme/site/.github/workflows/other.yml@refs/heads/main" }), trust)).toBe("job_workflow_ref");
    expect(mismatchWithTrust(await good({ job_workflow_ref: "evil/lib/.github/workflows/showcase.yml@refs/heads/main" }), trust)).toBe("job_workflow_ref");
    expect(mismatchWithTrust(await good({ job_workflow_ref: "nonsense" }), trust)).toBe("job_workflow_ref");
  });
  it("refuses a pull request event and checks the environment when the Trust names one", async () => {
    expect(mismatchWithTrust(await good({ event_name: "pull_request" }), trust)).toBe("event_name");
    expect(mismatchWithTrust(await good(), { ...trust, environment: "production" })).toBe("environment");
    expect(mismatchWithTrust(await good({ environment: "production" }), { ...trust, environment: "production" })).toBeNull();
  });
});

describe("githubKey (the one fetch)", () => {
  beforeEach(resetGithubKeysCache);
  it("fetches the fixed address once and keeps the keys", async () => {
    const f = fakeJwks([key]);
    expect(await githubKey("kid-one", { fetch: f.fetchImpl, now: () => NOW })).not.toBeNull();
    expect(await githubKey("kid-one", { fetch: f.fetchImpl, now: () => NOW + 1000 })).not.toBeNull();
    expect(f.calls).toEqual(["https://token.actions.githubusercontent.com/.well-known/jwks"]);
  });
  it("does not fetch again for made-up key ids within five minutes", async () => {
    const f = fakeJwks([key]);
    for (let i = 0; i < 5; i++) expect(await githubKey(`bogus-${i}`, { fetch: f.fetchImpl, now: () => NOW + i * 1000 })).toBeNull();
    expect(f.calls.length).toBe(1);
    expect(await githubKey("bogus", { fetch: f.fetchImpl, now: () => NOW + 301_000 })).toBeNull();
    expect(f.calls.length).toBe(2);
  });
  it("refuses when GitHub cannot be reached, answers wrongly or sends too much", async () => {
    for (const opt of [{ fail: true }, { status: 500 }, { body: "not json" }, { body: JSON.stringify({ keys: [] }) }, { body: "x".repeat(JWKS_MAX_BYTES + 1) }]) {
      resetGithubKeysCache();
      expect(await githubKey("kid-one", { fetch: fakeJwks([key], opt).fetchImpl, now: () => NOW })).toBeNull();
    }
  });
  it("uses held keys for a day when GitHub fails, then stops", async () => {
    const f = fakeJwks([key]);
    await githubKey("kid-one", { fetch: f.fetchImpl, now: () => NOW });
    const down = fakeJwks([], { fail: true }).fetchImpl;
    expect(await githubKey("kid-one", { fetch: down, now: () => NOW + 7_200_000 })).not.toBeNull();
    expect(await githubKey("kid-one", { fetch: down, now: () => NOW + 90_000_000 })).toBeNull();
  });
  it("leaves out keys that are too small or not RSA", async () => {
    const { generateKeyPairSync } = await import("node:crypto");
    const small = generateKeyPairSync("rsa", { modulusLength: 1024 }).publicKey.export({ format: "jwk" });
    const f = fakeJwks([], { body: JSON.stringify({ keys: [{ ...small, kid: "small" }, { kty: "EC", kid: "ec" }] }) });
    expect(await githubKey("small", { fetch: f.fetchImpl, now: () => NOW })).toBeNull();
  });
});
