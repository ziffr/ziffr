// POST /api/teams/messages over HTTP (spec 0076, ticket #1507): the Bot Connector token (missing, expired, wrongly
// signed, for another bot), the service address it names, the size limit, an activity that arrives twice, and nothing
// at all without the settings. Microsoft is the fake of `test/fake-teams`.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_TEAMS_BYTES, pruneTeamsActivities, TEAMS_ACTIVITIES_KEPT_DAYS, TEAMS_INVOKE_ANSWER } from "@ziffr/core/teams-inbound";
import { fakeTeams, fakeTeamsKey, teamsClaimOf } from "@ziffr/core/test/fake-teams";
import { POST } from "./route";

let teams: Awaited<ReturnType<typeof fakeTeams>>;
const sent: Activity[] = [];
beforeAll(async () => { teams = await fakeTeams(); });
afterAll(async () => {
  for (const a of sent) await teamsClaimOf(a).remove();
  await teams.stop();
});

type Activity = ReturnType<Awaited<ReturnType<typeof fakeTeams>>["activity"]>;
const isClaimed = async (a: Activity) => (await teamsClaimOf(a).count()) > 0;
/** Sends a body to the route; `authorization` null sends no header. */
const post = (body: Activity | string, authorization: string | null = teams.authorization()) => {
  if (typeof body !== "string") sent.push(body);
  return POST(new Request("https://ziffr.example.test/api/teams/messages", {
    method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "content-type": "application/json", ...(authorization === null ? {} : { authorization }) },
  }));
};

describe("POST /api/teams/messages", () => {
  it("takes a signed activity once, and a type it does not know changes nothing", async () => {
    for (const type of ["message", "installationUpdate", "conversationUpdate", "somethingNew"]) {
      const a = teams.activity({ type });
      const res = await post(a);
      expect(res.status).toBe(200);
      expect(await res.text()).toBe("");
      expect(await isClaimed(a)).toBe(true);
      expect((await post(a)).status).toBe(200);
    }
    // Nothing was sent to Teams for any of it.
    expect(teams.calls.filter((c) => c.path.includes("/v3/"))).toEqual([]);
  });

  it("claims a repeated activity once, also when both arrive together, and tells conversations apart", async () => {
    const a = teams.activity();
    expect((await Promise.all([post(a), post(a), post(a)])).map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await teamsClaimOf(a).count()).toBe(1);
    const elsewhere = teams.activity({ id: a.id });
    expect((await post(elsewhere)).status).toBe(200);
    expect(await isClaimed(elsewhere)).toBe(true);
  });

  it("refuses a missing, expired, wrongly signed or wrong-audience request, and claims nothing", async () => {
    const past = Math.floor(Date.now() / 1000) - 3600;
    const signed = teams.authorization();
    const refused: (string | null)[] = [
      null, "", "Bearer", "Bearer not.a.token", signed.replace("Bearer", "Basic"),
      teams.authorization({ exp: past }),
      teams.authorization({ nbf: Math.floor(Date.now() / 1000) + 3600 }),
      // Signed by a key Microsoft does not publish, under the published key's id and under its own.
      teams.authorization({}, { ...fakeTeamsKey(), kid: teams.published[0].kid }),
      teams.authorization({}, fakeTeamsKey()),
      `${signed.slice(0, signed.lastIndexOf("."))}.${Buffer.alloc(256, 1).toString("base64url")}`,
      teams.authorization({ aud: "11111111-1111-1111-1111-111111111111" }),
      teams.authorization({ iss: "https://login.microsoftonline.com/someone" }),
      teams.authorization({ serviceurl: undefined }),
    ];
    for (const authorization of refused) {
      const a = teams.activity();
      expect((await post(a, authorization)).status, String(authorization)).toBe(403);
      expect(await isClaimed(a)).toBe(false);
    }
  });

  it("refuses a service address other than the token's, and another channel", async () => {
    for (const change of [{ serviceUrl: "https://attacker.example.test/" }, { serviceUrl: "https://smba.trafficmanager.net/amer/" }, { channelId: "webchat" }]) {
      const a = teams.activity(change);
      expect((await post(a)).status).toBe(403);
      expect(await isClaimed(a)).toBe(false);
    }
    expect((await post("not json")).status).toBe(400);
    expect((await post("[]")).status).toBe(403);
    expect((await post(teams.activity({ id: "" }))).status).toBe(400);
  });

  it("answers a card's button with the same fixed words, also one that does nothing, and refuses one unsigned", async () => {
    const press = () => teams.activity({ type: "invoke", name: "adaptiveCard/action", value: { action: { verb: "ziffr_send", data: { delivery: 2_000_000_000, value: "12" } } } });
    const a = press();
    for (const res of [await post(a), await post(a)]) {
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(TEAMS_INVOKE_ANSWER);
    }
    const unsigned = press();
    const refused = await post(unsigned, null);
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe("");
    expect(await isClaimed(unsigned)).toBe(false);
  });

  it("refuses an oversize body, whether or not it says its length", async () => {
    const big = teams.activity({ text: "x".repeat(MAX_TEAMS_BYTES) });
    expect((await post(big)).status).toBe(413);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({ pull(c) { if (sent++ > 64) c.close(); else c.enqueue(new Uint8Array(16 * 1024).fill(120)); } });
    const res = await POST(new Request("https://ziffr.example.test/api/teams/messages", { method: "POST", body, headers: { authorization: teams.authorization() }, duplex: "half" } as RequestInit));
    expect(res.status).toBe(413);
    expect(await isClaimed(big)).toBe(false);
  });

  it("offers nothing without the preview switch, every setting and a public https address", async () => {
    const authorization = teams.authorization();
    for (const [name, value] of [["ZIFFR_TEAMS_PREVIEW", undefined], ["ZIFFR_TEAMS_PREVIEW", "true"], ["ZIFFR_TEAMS_APP_ID", undefined], ["ZIFFR_TEAMS_APP_SECRET", undefined], ["ZIFFR_TEAMS_TENANT_ID", undefined], ["ZIFFR_TEAMS_TENANT_ID", "common"], ["ZIFFR_SITE_URL", undefined], ["ZIFFR_SITE_URL", "http://ziffr.example.test"], ["ZIFFR_SITE_URL", "https://localhost:3000"]] as const) {
      const saved = process.env[name];
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
      const a = teams.activity();
      expect((await post(a, authorization)).status, `${name}=${value}`).toBe(404);
      expect(await isClaimed(a)).toBe(false);
      process.env[name] = saved;
    }
    expect((await post(teams.activity(), authorization)).status).toBe(200);
  });

  it("forgets claimed activities after 31 days", async () => {
    const old = teams.activity();
    const recent = teams.activity();
    await post(old);
    await post(recent);
    await teamsClaimOf(old).age(TEAMS_ACTIVITIES_KEPT_DAYS + 1);
    await teamsClaimOf(recent).age(TEAMS_ACTIVITIES_KEPT_DAYS - 1);
    await pruneTeamsActivities();
    expect(await isClaimed(old)).toBe(false);
    expect(await isClaimed(recent)).toBe(true);
  });
});
