// The peer standing gate (spec 0097, ticket 0, Licensing decision 8; GLOSSARY: Feature Access): hand-worked cases for the
// allowance rules, and against the real database that the key is the Workspace's: the free 3 with Ziffr Cloud and no grant,
// more with a grant (never above 50), none with 0, back to 3 when a grant ends, the same for an Owner, a Member and a Guest, and
// no setting or environment variable that raises it. Written for CI; the database part needs a local Supabase.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { featureAccess, setCloudFeatureAccount } from "@ziffr/core/feature-access";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { PEER_STANDING_MAX_PEERS, peerAllowanceOf, peerLimitWords, peerPickerState } from "./peer-allowance";
import { gatePeerStanding, PeerStandingLimit, peerStandingAllowance } from "./gate";
import { holdsPortfolioGrant, showAnonymousControls } from "./anonymous-ui";

describe("the allowance rules", () => {
  it("turns a Feature Access value into a number of peers", () => {
    expect(peerAllowanceOf(null)).toBe(50);
    expect(peerAllowanceOf(3)).toBe(3);
    expect(peerAllowanceOf(50)).toBe(50);
    expect(peerAllowanceOf(51)).toBe(50);
    expect(peerAllowanceOf(1_000_000_000)).toBe(PEER_STANDING_MAX_PEERS);
    expect(peerAllowanceOf(0)).toBe(0);
    expect(peerAllowanceOf(-5)).toBe(0);
    expect(peerAllowanceOf(2.5)).toBe(0);
    expect(peerAllowanceOf(true)).toBe(0);
    expect(peerAllowanceOf(Number.NaN)).toBe(0);
  });
  it("says in words what a pick lacks", () => {
    expect(peerLimitWords(3, 3)).toBeNull();
    expect(peerLimitWords(3, 4)).toBe("Your Ziffr includes 3 peers; this needs more.");
    expect(peerLimitWords(0, 0)).toBe("Where does each stand? is switched off for your Ziffr.");
    expect(peerLimitWords(0, 5)).toBe("Where does each stand? is switched off for your Ziffr.");
    expect(peerLimitWords(50, 50)).toBeNull();
    expect(peerLimitWords(50, 51)).toBe("Your Ziffr includes 50 peers; this needs more.");
  });
  it("greys the picker entry with its reason, with or without the Entry's name, and never a price", () => {
    expect(peerPickerState(3, 3)).toEqual({ greyed: false, reason: null });
    expect(peerPickerState(3, 4)).toEqual({ greyed: true, reason: "Your Ziffr includes 3 peers" });
    expect(peerPickerState(3, 4, "Portfolio")).toEqual({ greyed: true, reason: "Needs Portfolio for more than 3 peers" });
    expect(peerPickerState(3, 4, "   ")).toEqual({ greyed: true, reason: "Your Ziffr includes 3 peers" });
    expect(peerPickerState(3, 4, "x".repeat(61)).reason).toBe("Your Ziffr includes 3 peers");
    expect(peerPickerState(0, 0)).toEqual({ greyed: true, reason: "Switched off for your Ziffr" });
    expect(peerPickerState(0, 2, "Portfolio")).toEqual({ greyed: true, reason: "Needs Portfolio" });
  });
});

const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_CLOUD_KEY = KEY; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const c of cleanups.splice(0)) await c();
});
// The standing follows the full analysis: Business and the Trial (spec 0116).
const full = (account: string) => setCloudFeatureAccount({ cloud: true }, { account, size: null, overrides: [{ key: "analyses_paid", value: true, reason: "Test", endsAt: null }] });
async function team() {
  const w = await workspace("Peer standing");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  await full(owner);
  const member = await w.person("member");
  const guest = await w.person("guest");
  return { owner, actors: { owner: w.actor(owner), member: w.actor(member), guest: w.actor(guest) } };
}
const ids = (n: number) => Array.from({ length: n }, (_, i) => `m${i}`);
const grant = (account: string, value: number, endsAt: string | null = null) =>
  setCloudFeatureAccount(caller, { account, size: null, overrides: [{ key: "analyses_paid", value: true, reason: "Test", endsAt: null }, { key: "peer_standing_peers", value, reason: "Test", endsAt }] });

describe("the gate against the database", () => {
  it("is off without the full analysis, as on Team: nothing is allowed and the refusal names Business", async () => {
    const { owner, actors } = await team();
    await setCloudFeatureAccount(caller, { account: owner, size: null, overrides: [] });
    expect(await peerStandingAllowance(actors.owner)).toBe(0);
    await expect(gatePeerStanding(actors.owner, ids(3))).rejects.toThrow("Where does each stand? is included in the Business plan and in the Trial.");
  });

  it("allows the free 3 with Ziffr Cloud and no grant, for an Owner, a Member and a Guest alike, and refuses 4 in words", async () => {
    const { actors } = await team();
    for (const actor of Object.values(actors)) {
      expect(await peerStandingAllowance(actor)).toBe(3);
      await expect(gatePeerStanding(actor, ids(3))).resolves.toMatchObject({ allowed: 3 });
      await expect(gatePeerStanding(actor, ids(4))).rejects.toBeInstanceOf(PeerStandingLimit);
      await expect(gatePeerStanding(actor, ids(4))).rejects.toBeInstanceOf(Forbidden);
      await expect(gatePeerStanding(actor, ids(4))).rejects.toThrow("Your Ziffr includes 3 peers; this needs more.");
    }
  });

  it("gives more with a grant, never above 50, and none at all with 0", async () => {
    const { owner, actors } = await team();
    await grant(owner, 12);
    expect(await peerStandingAllowance(actors.member)).toBe(12);
    await expect(gatePeerStanding(actors.guest, ids(12))).resolves.toMatchObject({ allowed: 12 });
    await expect(gatePeerStanding(actors.guest, ids(13))).rejects.toBeInstanceOf(PeerStandingLimit);
    await grant(owner, 1_000);
    expect(await peerStandingAllowance(actors.owner)).toBe(50);
    await expect(gatePeerStanding(actors.owner, ids(51))).rejects.toBeInstanceOf(PeerStandingLimit);
    await grant(owner, 0);
    expect(await peerStandingAllowance(actors.owner)).toBe(0);
    await expect(gatePeerStanding(actors.owner, ids(3))).rejects.toThrow("switched off");
    await expect(gatePeerStanding(actors.member, ids(0))).rejects.toThrow("switched off");
  });

  it("falls back to the free 3 when a grant ends, and keeps nothing stored", async () => {
    const { owner, actors } = await team();
    await grant(owner, 20, "2999-01-01T00:00:00Z");
    expect(await peerStandingAllowance(actors.owner)).toBe(20);
    await db().from("feature_access_overrides").update({ ends_at: "2000-01-01T00:00:00Z" }).eq("person_id", owner).eq("key", "peer_standing_peers");
    expect(await peerStandingAllowance(actors.owner)).toBe(3);
    await expect(gatePeerStanding(actors.owner, ids(4))).rejects.toBeInstanceOf(PeerStandingLimit);
    expect((await featureAccess(actors.owner, "peer_standing_peers")).value).toBe(3);
  });

  it("shows the anonymous-view screens only with the Portfolio grant, or where one is already in use (spec 0097 ticket 9)", async () => {
    const { owner, actors } = await team();
    expect(await holdsPortfolioGrant(actors.owner)).toBe(false);
    expect(await showAnonymousControls(actors.owner, false)).toBe(false);
    expect(await showAnonymousControls(actors.owner, true)).toBe(true); // a switch that is on, or a published view, can still be ended
    await grant(owner, 3);
    expect(await holdsPortfolioGrant(actors.owner)).toBe(false); // the free taste is not the grant
    await grant(owner, 10);
    expect(await holdsPortfolioGrant(actors.owner)).toBe(true);
    expect(await showAnonymousControls(actors.owner, false)).toBe(true);
    await grant(owner, 0);
    expect(await showAnonymousControls(actors.owner, false)).toBe(false);
  });

  it("counts the distinct peers of the list it is given, so a repeated id is one peer and a list cannot be understated", async () => {
    const { actors } = await team();
    await expect(gatePeerStanding(actors.owner, ["a", "b", "c", "a", "b"])).resolves.toEqual({ allowed: 3, peers: ["a", "b", "c"] });
    await expect(gatePeerStanding(actors.owner, ["a", "b", "c", "d", "a"])).rejects.toBeInstanceOf(PeerStandingLimit);
  });

  it("refuses a list that is not an array of ids", async () => {
    const { actors } = await team();
    for (const bad of [[""], [1], [null], "abc", undefined, { length: 2 }]) await expect(gatePeerStanding(actors.owner, bad as never)).rejects.toBeInstanceOf(PeerStandingLimit);
  });

  it("keeps one Workspace's grant to itself: another Workspace of another account stays at 3", async () => {
    const a = await team();
    const b = await team();
    await grant(a.owner, 30);
    expect(await peerStandingAllowance(a.actors.member)).toBe(30);
    expect(await peerStandingAllowance(b.actors.owner)).toBe(3);
    await expect(gatePeerStanding(b.actors.guest, ids(4))).rejects.toBeInstanceOf(PeerStandingLimit);
  });

  it("is not raised by an environment variable or a header-like input: the allowance reads only Feature Access", async () => {
    const { actors } = await team();
    process.env[["ZIFFR", "PEER_STANDING_PEERS"].join("_")] = "50";
    process.env.PEER_STANDING_PEERS = "50";
    try {
      expect(await peerStandingAllowance(actors.owner)).toBe(3);
    } finally {
      delete process.env[["ZIFFR", "PEER_STANDING_PEERS"].join("_")];
      delete process.env.PEER_STANDING_PEERS;
    }
  });
});
