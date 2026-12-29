// Console Sign-in against the database: who is vouched for, and that a code works once, for its console, with its proof.
import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { consoleSignIn, exchangeConsoleCode, issueConsoleCode } from "./console-signin";
import { workspace } from "./test/db-fixtures";

const env = { ZIFFR_CONSOLE_URL: "https://server.example.com/signin/ziffr", ZIFFR_CONSOLE_SECRET: "s".repeat(32) };
const secret = env.ZIFFR_CONSOLE_SECRET;
const signedIn = (hoursAgo = 0) => ({ signedInAt: new Date(Date.now() - hoursAgo * 3_600_000).toISOString() });
const pair = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, codeChallenge: createHash("sha256").update(verifier).digest("base64url") };
};

let w: Awaited<ReturnType<typeof workspace>>;
let owner: string;
let member: string;
let email: string;

beforeAll(async () => {
  w = await workspace("Console");
  email = `o-${randomBytes(6).toString("hex")}@example.test`;
  owner = await w.person("owner", { email, signIn: true });
  member = await w.person("member", { email: `m-${randomBytes(6).toString("hex")}@example.test`, signIn: true });
});
afterAll(async () => { await w.cleanup(); });

async function code(codeChallenge: string) {
  const r = await issueConsoleCode({ personId: owner, ...signedIn() }, { state: "x".repeat(20), codeChallenge }, env);
  if (!("redirect" in r)) throw new Error(`refused: ${r.refused}`);
  return new URL(r.redirect).searchParams.get("code")!;
}

describe("console sign-in", () => {
  it("is off without both settings and takes only a secure address", () => {
    expect(consoleSignIn({})).toBeNull();
    expect(consoleSignIn({ ...env, ZIFFR_CONSOLE_SECRET: "short" })).toBeNull();
    expect(consoleSignIn({ ...env, ZIFFR_CONSOLE_URL: "http://server.example.com/signin" })).toBeNull();
    expect(consoleSignIn(env)?.url).toBe(env.ZIFFR_CONSOLE_URL);
  });

  it("refuses a Member, a session without a second factor and a malformed request", async () => {
    const request = { state: "x".repeat(20), codeChallenge: pair().codeChallenge };
    expect(await issueConsoleCode({ personId: member, ...signedIn() }, request, env)).toEqual({ refused: "not_allowed" });
    expect(await issueConsoleCode({ personId: owner, ...signedIn(9) }, request, env)).toEqual({ refused: "sign_in" });
    expect(await issueConsoleCode({ personId: owner, ...signedIn() }, { ...request, state: "a b" }, env)).toEqual({ refused: "bad_request" });
  });

  it("refuses a session that does not say when it was signed in", async () => {
    const request = { state: "x".repeat(20), codeChallenge: pair().codeChallenge };
    expect(await issueConsoleCode({ personId: owner }, request, env)).toEqual({ refused: "sign_in" });
  });

  it("trades a code once, for the fixed address", async () => {
    const { verifier, codeChallenge } = pair();
    const c = await code(codeChallenge);
    expect(await exchangeConsoleCode({ secret: "w".repeat(32), code: c, verifier }, env)).toBeNull();
    expect(await exchangeConsoleCode({ secret, code: c, verifier }, env)).toEqual({ email, role: "owner_or_admin", aal: "aal2", audience: env.ZIFFR_CONSOLE_URL });
    expect(await exchangeConsoleCode({ secret, code: c, verifier }, env)).toBeNull();
  });

  it("refuses a wrong proof, another console, a late code and a lost role", async () => {
    const a = pair();
    expect(await exchangeConsoleCode({ secret, code: await code(a.codeChallenge), verifier: pair().verifier }, env)).toBeNull();
    expect(await exchangeConsoleCode({ secret, code: await code(a.codeChallenge), verifier: a.verifier }, { ...env, ZIFFR_CONSOLE_URL: "https://other.example.com/x" })).toBeNull();
    const late = await code(a.codeChallenge);
    await db().from("console_signin_codes").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("person_id", owner);
    expect(await exchangeConsoleCode({ secret, code: late, verifier: a.verifier }, env)).toBeNull();
    const lost = await code(a.codeChallenge);
    await w.person("owner"); // a Workspace keeps an Owner
    const { error } = await db().from("memberships").update({ role: "member" }).eq("user_id", owner).eq("workspace_id", w.id);
    expect(error).toBeNull();
    expect(await exchangeConsoleCode({ secret, code: lost, verifier: a.verifier }, env)).toBeNull();
  });
});
