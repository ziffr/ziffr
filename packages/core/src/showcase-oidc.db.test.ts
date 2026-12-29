// The CI exchange against the real database (spec 0102 ticket 8b; GLOSSARY: Showcase Trust): a workflow whose token matches the Trust of
// a Showcase gets a Showcase Key of 15 minutes for that Showcase and showcase:build only; every other case gets the one refusal, a
// token or run is used once, the key goes with the Trust, and the reason is in the audit and never in the answer.
import { SIGNED_IN } from "./test/db-fixtures";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { authenticateShowcaseKey, showcaseKeyActor } from "./showcase-keys";
import { exchangeGithubToken, ShowcaseOidcOff, ShowcaseOidcRefused, SHOWCASE_OIDC_REFUSED } from "./showcase-oidc";
import { resetGithubKeysCache } from "./showcase-oidc-keys";
import { createShowcase, showcaseGate, suspendPartner } from "./showcase-service";
import { addShowcaseTrust, removeShowcaseTrust } from "./showcase-trusts";
import { AUDIENCE, claims, fakeJwks, makeKey, sign } from "./test/oidc-fixtures";
import { showcasePartners } from "./test/showcase-fixtures";

const key = makeKey("kid-db");
const jwks = fakeJwks([key]);
const NOW = Date.now();
let n = 0;
const ip = () => `192.0.2.${100 + (n++ % 100)}`;
let ctx: Awaited<ReturnType<typeof showcasePartners>>;
let slugA = "", slugB = "";
const admin = () => ctx.A.admin;
const tag = randomUUID().replace(/-/g, "").slice(0, 6);

const ask = (over: Record<string, unknown> = {}, input: Record<string, unknown> = {}, address: string | null = ip()) =>
  exchangeGithubToken({ token: sign(key, claims(NOW, over)), showcase: "fund", audience: AUDIENCE, address, partner: slugA, ...input }, { fetch: jwks.fetchImpl, now: () => NOW });
const refused = (p: Promise<unknown>) => expect(p).rejects.toThrow(new ShowcaseOidcRefused().message);
const setting = async (name: string, value: string | null) => {
  if (value === null) await db().from("installation_settings").delete().eq("name", name);
  else await db().from("installation_settings").upsert({ name, value });
};

beforeAll(async () => {
  ctx = await showcasePartners();
  const slug = async (id: string) => (await db().from("showcase_partners").select("slug").eq("id", id).single()).data!.slug as string;
  [slugA, slugB] = [await slug(ctx.A.id), await slug(ctx.B.id)];
  await setting("ZIFFR_SHOWCASE_OIDC", "true");
  await addShowcaseTrust(admin(), "fund", { repository: "acme/site", repositoryId: 1001, ownerId: 2002, refs: ["refs/heads/main"], workflow: ".github/workflows/showcase.yml@refs/heads/main" });
}, 120_000);
beforeEach(() => resetGithubKeysCache());
afterAll(async () => { await db().from("showcase_oidc_tokens").delete().neq("id", 0); await ctx.cleanup(); });

describe("the CI exchange", () => {
  it("takes the new key back when the second count of live keys fails", async () => {
    const before = async () => (await db().from("showcase_keys").select("id", { count: "exact", head: true }).eq("partner_id", ctx.A.id).eq("kind", "ephemeral")).count;
    const start = await before();
    let calls = 0;
    const countLive = async () => { if (++calls === 2) throw new Error("count failed"); return 0; };
    await expect(exchangeGithubToken({ token: sign(key, claims(NOW, { run_id: `cnt-${tag}`, jti: `cnt-${tag}` })), showcase: "fund", audience: AUDIENCE, address: ip(), partner: slugA }, { fetch: jwks.fetchImpl, now: () => NOW, countLive })).rejects.toThrow(new ShowcaseOidcRefused().message);
    expect(calls).toBe(2);
    expect(await before()).toBe(start);
  });
  it("gives a key of 15 minutes, for the one Showcase, with showcase:build only", async () => {
    const made = await ask();
    expect(made.showcase).toBe("fund");
    expect(Date.parse(made.expiresAt) - NOW).toBeGreaterThan(14 * 60_000);
    expect(Date.parse(made.expiresAt) - NOW).toBeLessThanOrEqual(15 * 60_000 + 1000);
    const auth = (await authenticateShowcaseKey(made.key, { address: "192.0.2.250" }))!;
    expect(auth).toMatchObject({ scopes: ["showcase:build"], onlyShowcase: "fund", partnerId: ctx.A.id });
    const actor = showcaseKeyActor(auth);
    await expect(showcaseGate(actor, "builder", "showcase:build")).resolves.toBeDefined();
    await expect(showcaseGate(actor, "builder", "showcase:words")).rejects.toThrow();
  });
  it("uses a token once, and a workflow run once", async () => {
    const same = claims(NOW, { run_id: "900", jti: `once-${tag}` });
    const token = sign(key, same);
    await ask({}, { token });
    await refused(ask({}, { token }));
    await refused(ask({ run_id: "900", jti: `other-${tag}` }));
    await expect(ask({ run_id: "900", run_attempt: "2", jti: `third-${tag}` })).resolves.toBeDefined();
  });
  it("refuses a wrong repository number, a renamed-to-old-name repository, branch, workflow and audience, all the same", async () => {
    await refused(ask({ repository_id: "7777", run_id: "1" }));
    await refused(ask({ ref: "refs/heads/dev", run_id: "2" }));
    await refused(ask({ job_workflow_ref: "acme/site/.github/workflows/x.yml@refs/heads/main", run_id: "3" }));
    await refused(ask({ aud: "https://elsewhere.example.test", run_id: "4" }));
    await refused(ask({ exp: Math.floor(NOW / 1000) - 600, iat: Math.floor(NOW / 1000) - 900, nbf: Math.floor(NOW / 1000) - 900, run_id: "5" }));
  });
  it("says the same to an outsider whatever fails, and logs the claim for the Partner only", async () => {
    const e = (await ask({ repository_id: "7777", run_id: "6" }).catch((x: unknown) => x)) as Error;
    expect(e.message).toBe(SHOWCASE_OIDC_REFUSED);
    const { data } = await db().from("installation_audit_events").select("subject").eq("kind", "showcase.oidc_refused").like("subject", `${slugA}/fund: repository_id%`);
    expect(data?.length).toBeGreaterThan(0);
    await refused(ask({}, { showcase: "no-such" }));
    await refused(ask({}, { partner: "nobody" }));
    const { data: none } = await db().from("installation_audit_events").select("subject").eq("kind", "showcase.oidc_refused").like("subject", "%no-such%");
    expect(none).toEqual([]);
  });
  it("refuses a Showcase that has no Trust, another Partner's name and bad names", async () => {
    await createShowcase(admin(), `bare${tag}`);
    await refused(ask({ run_id: "7" }, { showcase: `bare${tag}` }));
    await refused(ask({ run_id: "8" }, { partner: slugB }));
    await refused(ask({ run_id: "9" }, { showcase: "A/../b" }));
    await refused(ask({ run_id: "10" }, { showcase: 5 }));
  });
  it("refuses without an address, and after too many wrong tries from one", async () => {
    await refused(ask({ run_id: "11" }, {}, null));
    const bad = "192.0.2.77";
    await setting("ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR", "3");
    for (let i = 0; i < 3; i++) await refused(ask({ repository_id: "5", run_id: `2${i}` }, {}, bad));
    await refused(ask({ run_id: "30" }, {}, bad));
    await setting("ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR", "1000");
  });
  it("never passes the cap of live keys, also when many exchanges run at once", async () => {
    await db().from("showcase_keys").update({ revoked_at: new Date().toISOString() }).eq("partner_id", ctx.A.id).not("trust_id", "is", null);
    const results = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => ask({ run_id: `${500 + i}`, jti: `race-${i}-${tag}` })));
    const made = results.filter((r) => r.status === "fulfilled").length;
    const { count } = await db().from("showcase_keys").select("id", { count: "exact", head: true }).eq("partner_id", ctx.A.id).not("trust_id", "is", null).is("revoked_at", null);
    expect(made).toBeLessThanOrEqual(5);
    expect(count).toBe(made);
  });
  it("refuses an ephemeral key of over an hour even when the row claims it was made later", async () => {
    const later = new Date(NOW + 3 * 3600_000).toISOString();
    const { data: trust } = await db().from("showcase_trusts").select("id, showcase_id").eq("partner_id", ctx.A.id).limit(1).single();
    const { error } = await db().from("showcase_keys").insert({ partner_id: ctx.A.id, person_id: ctx.A.admin.personId, name: "y", prefix: `y${tag}`.slice(0, 12), secret_hash: "1".repeat(64), kind: "ephemeral", trust_id: trust!.id, showcase_id: trust!.showcase_id, scopes: ["showcase:build"], created_at: later, expires_at: new Date(NOW + 4 * 3600_000).toISOString() });
    expect(error).not.toBeNull();
  });
  it("keeps the database shape: an ephemeral key needs a Trust, one Showcase and build only", async () => {
    const { error } = await db().from("showcase_keys").insert({ partner_id: ctx.A.id, person_id: ctx.A.admin.personId, name: "x", prefix: `x${tag}`.slice(0, 12), secret_hash: "0".repeat(64), kind: "ephemeral", scopes: ["showcase:read"], expires_at: new Date(NOW + 60_000).toISOString() });
    expect(error).not.toBeNull();
  });
  it("makes no key for a suspended Partner or after the Trust is ended, and none when it is switched off", async () => {
    await suspendPartner({ personId: ctx.staff, ...SIGNED_IN }, ctx.A.id, true);
    await refused(ask({ run_id: "40" }));
    await suspendPartner({ personId: ctx.staff, ...SIGNED_IN }, ctx.A.id, false);
    await setting("ZIFFR_SHOWCASE_OIDC", "false");
    await expect(ask({ run_id: "41" })).rejects.toBeInstanceOf(ShowcaseOidcOff);
    await setting("ZIFFR_SHOWCASE_OIDC", "true");
    const made = await ask({ run_id: "42" });
    await removeShowcaseTrust(admin(), "fund");
    expect(await authenticateShowcaseKey(made.key, { address: "192.0.2.251" })).toBeNull();
    await refused(ask({ run_id: "43" }));
  });
});
