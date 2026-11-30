// The calls to Microsoft for the Teams bot (spec 0076): which addresses a call can go to, how long the token and the
// signing keys are kept, and the checks on a Bot Connector token that a request over HTTP cannot reach.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetTeamsKeys, sendTeamsActivity, teamsActivitiesUrl, teamsApiOverride, teamsAppNow, teamsSigningKey, teamsToken, TEAMS_KEYS_REFRESH_MS, TEAMS_KEYS_RETRY_MS, TEAMS_KEYS_UNKNOWN_MS } from "./teams-api";
import { teamsRequestToken, TEAMS_SKEW_SECONDS } from "./teams-inbound";
import { fakeTeams, fakeTeamsKey, teamsJwt, TEAMS_SERVICE_URL } from "./test/fake-teams";

let teams: Awaited<ReturnType<typeof fakeTeams>>;
beforeEach(async () => { teams = await fakeTeams(); });
afterEach(async () => { await teams.stop(); });

const OPENID = "/v1/.well-known/openidconfiguration";
const TO = { serviceUrl: TEAMS_SERVICE_URL, conversationId: "a:1" };
const app = async () => (await teamsAppNow())!;

describe("where a call can go", () => {
  it("builds an address only on Microsoft's messaging host, whatever the data says", () => {
    expect(teamsActivitiesUrl(TO, {})).toBe("https://smba.trafficmanager.net/emea/v3/conversations/a%3A1/activities");
    expect(teamsActivitiesUrl({ ...TO, conversationId: "19:a/../b?x#y", replyToId: "12" }, {})).toBe("https://smba.trafficmanager.net/emea/v3/conversations/19%3Aa%2F..%2Fb%3Fx%23y/activities/12");
    for (const serviceUrl of ["http://smba.trafficmanager.net/emea/", "https://smba.trafficmanager.net.example.test/", "https://x@smba.trafficmanager.net/", "https://smba.trafficmanager.net@example.test/", "https://smba.trafficmanager.net:8443/", "https://smba.trafficmanager.net/emea/../x", "https://smba.trafficmanager.net/emea?x=1", "https://smba.trafficmanager.net\\@example.test/", "https://example.test/"]) {
      expect(teamsActivitiesUrl({ ...TO, serviceUrl }, {}), serviceUrl).toBeNull();
    }
    for (const conversationId of ["", ".", "..", "x".repeat(501)]) expect(teamsActivitiesUrl({ ...TO, conversationId }, {})).toBeNull();
    expect(teamsActivitiesUrl({ ...TO, replyToId: ".." }, {})).toBeNull();
  });

  it("ignores ZIFFR_TEAMS_API_URL in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(teamsApiOverride({ ZIFFR_TEAMS_API_URL: "http://127.0.0.1:4000" })).toBeNull();
    vi.unstubAllEnvs();
  });

  it("lets ZIFFR_TEAMS_API_URL name only an address on this machine", () => {
    expect(teamsApiOverride({ ZIFFR_TEAMS_API_URL: "http://127.0.0.1:4000/" })).toBe("http://127.0.0.1:4000");
    for (const url of ["https://example.test", "http://127.0.0.1.example.test", "http://127.0.0.1@example.test", "http://localhost:1@example.test"]) {
      expect(teamsApiOverride({ ZIFFR_TEAMS_API_URL: url }), url).toBeNull();
    }
  });

  it("sends with the organisation's token, and nothing for an address it refuses", async () => {
    await expect(sendTeamsActivity(await app(), { ...TO, serviceUrl: "https://example.test/" }, { type: "message", text: "hi" })).rejects.toThrow(/bad_address/);
    expect(teams.calls).toEqual([]);
    expect((await sendTeamsActivity(await app(), TO, { type: "message", text: "hi" })).id).toBeTruthy();
    expect(teams.calls.map((c) => c.path)).toEqual([`/${teams.tenantId}/oauth2/v2.0/token`, "/emea/v3/conversations/a%3A1/activities"]);
    expect(teams.calls[1].authorization).toBe("Bearer fake-token-1");
  });
});

describe("the bot's token", () => {
  it("is kept until shortly before it expires, and asked for again after", async () => {
    const now = Date.now();
    expect(await teamsToken(await app(), now)).toBe("fake-token-1");
    expect(await teamsToken(await app(), now + 3_200_000)).toBe("fake-token-1");
    expect(await teamsToken(await app(), now + 3_400_000)).toBe("fake-token-2");
  });

  it("is not reused after the secret changes, and a refusal keeps only the code", async () => {
    await teamsToken(await app());
    const wrong = { ...(await app()), secret: "another-secret-value" };
    const error = await teamsToken(wrong).then(() => null, (e: Error) => e);
    expect(error?.message).toContain("invalid_client");
    expect(error?.message).not.toContain("AADSTS");
    expect(error?.message).not.toContain(wrong.secret);
  });
});

describe("the signing keys", () => {
  it("are read once, then daily", async () => {
    const now = Date.now();
    const kid = teams.published[0].kid;
    await Promise.all([teamsSigningKey(kid, now), teamsSigningKey(kid, now), teamsSigningKey(kid, now)]);
    await teamsSigningKey(kid, now + TEAMS_KEYS_REFRESH_MS - 1000);
    expect(teams.asked(OPENID)).toBe(1);
    await teamsSigningKey(kid, now + TEAMS_KEYS_REFRESH_MS + 1000);
    expect(teams.asked(OPENID)).toBe(2);
  });

  it("are not read at will by a caller who names unknown keys", async () => {
    const now = Date.now();
    expect(await teamsSigningKey(teams.published[0].kid, now)).not.toBeNull();
    for (let i = 1; i <= 20; i++) expect(await teamsSigningKey(`unknown-${i}`, now + i * 1000)).toBeNull();
    expect(teams.asked(OPENID)).toBe(1);
    // A new key of Microsoft's is found once the hour is over.
    const next = fakeTeamsKey();
    teams.published.push(next);
    expect(await teamsSigningKey(next.kid, now + TEAMS_KEYS_UNKNOWN_MS + 1000)).not.toBeNull();
    expect(teams.asked(OPENID)).toBe(2);
  });

  it("are not asked for again within a minute of a failed read", async () => {
    const now = Date.now();
    const kid = teams.published[0].kid;
    teams.state.keysDown = true;
    expect(await teamsSigningKey(kid, now)).toBeNull();
    expect(await teamsSigningKey(kid, now + 1000)).toBeNull();
    expect(teams.asked(OPENID)).toBe(1);
    teams.state.keysDown = false;
    expect(await teamsSigningKey(kid, now + TEAMS_KEYS_RETRY_MS + 1000)).not.toBeNull();
  });
});

describe("a Bot Connector token", () => {
  const check = (header: string, now?: number) => teamsRequestToken(header, now);

  it("gives the service address it names, with five minutes of clock skew and no more", async () => {
    forgetTeamsKeys();
    expect(await check(teams.authorization())).toEqual({ serviceUrl: TEAMS_SERVICE_URL });
    const seconds = Math.floor(Date.now() / 1000);
    expect(await check(teams.authorization({ exp: seconds - TEAMS_SKEW_SECONDS + 30 }))).not.toBeNull();
    expect(await check(teams.authorization({ exp: seconds - TEAMS_SKEW_SECONDS - 30 }))).toBeNull();
    expect(await check(teams.authorization({ nbf: seconds + TEAMS_SKEW_SECONDS - 30 }))).not.toBeNull();
    expect(await check(teams.authorization({ nbf: seconds + TEAMS_SKEW_SECONDS + 30 }))).toBeNull();
    for (const change of [{ exp: undefined }, { exp: "9999999999" }, { nbf: undefined }, { serviceurl: "" }, { serviceUrl: TEAMS_SERVICE_URL, serviceurl: undefined }, { aud: [teams.appId] }]) {
      expect(await check(teams.authorization(change)), JSON.stringify(change)).toBeNull();
    }
  });

  it("is RS256 only, by a key endorsed for Teams", async () => {
    const jwt = (header: Record<string, unknown>) => `Bearer ${teamsJwt(teams.published[0], teams.claims(), header)}`;
    for (const header of [{ alg: "none" }, { alg: "HS256" }, { alg: "RS512" }, { crit: ["exp"] }, { kid: undefined }]) {
      expect(await check(jwt(header)), JSON.stringify(header)).toBeNull();
    }
    const [head, claims] = jwt({ alg: "none" }).slice("Bearer ".length).split(".");
    expect(await check(`Bearer ${head}.${claims}.`)).toBeNull();
    const other = fakeTeamsKey(["webchat"]);
    teams.published.push(other);
    forgetTeamsKeys();
    expect(await check(teams.authorization({}, other))).toBeNull();
    expect(await check(teams.authorization())).not.toBeNull();
  });
});
