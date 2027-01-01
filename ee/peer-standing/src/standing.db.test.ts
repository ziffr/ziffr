// The Method `standing` behind its gate (spec 0097, ticket 1; GLOSSARY: Peer standing, Feature Access): the one entry `peerStanding`
// asks the gate first and works out the numbers from the very peers the gate counted. Against the real database, because the gate
// reads the Workspace's Feature Access. Written for CI; needs a local Supabase.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setCloudFeatureAccount } from "@ziffr/core/feature-access";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { PeerStandingLimit } from "./gate";
import { peerStanding, type PeerInput } from "./standing";

const KEY = "k".repeat(40);
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_CLOUD_KEY = KEY; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const c of cleanups.splice(0)) await c();
});
// The standing follows the full analysis: Business and the Trial (spec 0116).
const full = (account: string) => setCloudFeatureAccount({ cloud: true }, { account, size: null, overrides: [{ key: "analyses_paid", value: true, reason: "Test", endsAt: null }] });
async function team() {
  const w = await workspace("Peer standing Method");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  await full(owner);
  const guest = await w.person("guest");
  return { owner, actors: { owner: w.actor(owner), guest: w.actor(guest) } };
}
const peers = (values: number[]): PeerInput[] => values.map((v, i) => ({ id: `m${i}`, name: `Peer ${i}`, value: v, unit: "%", format: "percent", polarity: "higher", period: "2026-Q3" }));

describe("the Method behind the gate", () => {
  it("works out 3 peers for anyone with the free taste, and refuses 4 before any number is worked out", async () => {
    const { actors } = await team();
    for (const actor of Object.values(actors)) {
      expect(await peerStanding(actor, peers([1, 2, 3]))).toMatchObject({ kind: "standing", middle: 2, counted: 3 });
      await expect(peerStanding(actor, peers([1, 2, 3, 4]))).rejects.toBeInstanceOf(PeerStandingLimit);
    }
  });

  it("works out from the distinct peers the gate counted: a peer listed twice counts once, with its first entry", async () => {
    const { actors } = await team();
    const listed = [...peers([1, 2, 3]), { ...peers([99])[0], id: "m0", value: 99 }, ...peers([5, 5, 5, 5]).slice(3)];
    // m0 twice (1 then 99) and m3 once: 4 distinct peers, over the free 3.
    await expect(peerStanding(actors.owner, listed)).rejects.toBeInstanceOf(PeerStandingLimit);
    const twice = [...peers([1, 2, 3]), { ...peers([99])[0], id: "m0", value: 99 }];
    const r = await peerStanding(actors.owner, twice);
    expect(r).toMatchObject({ kind: "standing", picked: 3, counted: 3, middle: 2, highest: { value: 3 } });
  });

  it("gives more with a grant, and the standing is the same whoever asks", async () => {
    const { owner, actors } = await team();
    await setCloudFeatureAccount({ cloud: true }, { account: owner, size: null, overrides: [{ key: "analyses_paid", value: true, reason: "Test", endsAt: null }, { key: "peer_standing_peers", value: 8, reason: "Test", endsAt: null }] });
    const eight = peers([10, 20, 30, 40, 50, 60, 70, 80]);
    expect(await peerStanding(actors.guest, eight)).toEqual(await peerStanding(actors.owner, eight));
    expect(await peerStanding(actors.owner, eight)).toMatchObject({ kind: "standing", middle: 45, quartiles: { q1: 27.5, q3: 62.5 } });
    await expect(peerStanding(actors.owner, peers([1, 2, 3, 4, 5, 6, 7, 8, 9]))).rejects.toBeInstanceOf(PeerStandingLimit);
  });
});
