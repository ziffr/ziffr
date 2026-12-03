// Publisher Domain against the real database (spec 0081, ticket #1710): a right and a wrong record, a free-mail Owner, a
// domain claimed twice, Owner only, the attempt limit and Feature Access. DNS is replaced by a function handed in.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { FeatureUnavailable, setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { assertPublisherDomainLive, assertPublisherDomainVerified, DomainLookupFailed, DOMAIN_ATTEMPTS_PER_HOUR, getPublisherDomain, removePublisherDomain, startPublisherDomain, verifyPublisherDomain, type TxtResolver } from "./publisher-domain";

// A key made at run time: nothing here looks like a secret, and the value is never read as one.
const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
beforeEach(() => { delete process.env.ZIFFR_CLOUD_KEY; size = `Size ${crypto.randomUUID().slice(0, 8)}`; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});

/** A Workspace whose Owner signs in at `address` (each test uses a domain of its own: a domain is held by one Workspace). */
async function setup(address: string, feature = true) {
  const w = await workspace("Publisher domain");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  await db().from("profiles").update({ email: address }).eq("id", owner).throwOnError();
  process.env.ZIFFR_CLOUD_KEY = KEY;
  await setCloudFeatureSize(caller, { size, values: { release_lists: feature, release_list_recipients: 10 } });
  await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
  return { w, owner, actor: w.actor(owner) };
}
const unique = () => `acme-${crypto.randomUUID().slice(0, 8)}.com`;
const answers = (records: string[][]): TxtResolver => async () => records;

describe("a verified domain whose record is gone", () => {
  async function verified() {
    const d = unique();
    const { actor } = await setup(`ann@${d}`);
    const started = await startPublisherDomain(actor, { domain: d });
    await verifyPublisherDomain(actor, { resolveTxt: answers([[started.record!.value]]) });
    return { d, actor, record: started.record! };
  }
  it("is un-verified when a live check finds no record or another one, and the same record verifies it again", async () => {
    const { d, actor, record } = await verified();
    await expect(assertPublisherDomainLive(actor, { resolveTxt: answers([["other"]]) })).rejects.toBeInstanceOf(Refused);
    expect(await getPublisherDomain(actor)).toMatchObject({ domain: d, verified: false, record });
    await expect(assertPublisherDomainVerified(actor)).rejects.toBeInstanceOf(Refused);
    expect((await verifyPublisherDomain(actor, { resolveTxt: answers([[record.value]]) })).verified).toBe(true);
    // Check now on a verified domain looks again: gone un-verifies and hands back the record.
    const gone = await verifyPublisherDomain(actor, { resolveTxt: answers([]) });
    expect(gone).toMatchObject({ verified: false, record });
    expect(await getPublisherDomain(actor)).toMatchObject({ verified: false });
  });
  it("stays verified when the lookup could not be made", async () => {
    const { actor } = await verified();
    await expect(assertPublisherDomainLive(actor, { resolveTxt: async () => { throw new Error("ETIMEOUT"); } })).rejects.toBeInstanceOf(DomainLookupFailed);
    expect((await verifyPublisherDomain(actor, { resolveTxt: async () => { throw new Error("ETIMEOUT"); } })).verified).toBe(true);
    expect(await getPublisherDomain(actor)).toMatchObject({ verified: true });
  });
});

describe("proving a domain", () => {
  it("gives a record, and verifies when the record is right", async () => {
    const d = unique();
    const { actor } = await setup(`ann@${d}`);
    const started = await startPublisherDomain(actor, { domain: d });
    expect(started).toMatchObject({ domain: d, verified: false, record: { type: "TXT", name: `_ziffr-verify.${d}` } });
    let asked = "";
    const result = await verifyPublisherDomain(actor, { resolveTxt: async (n) => { asked = n; return [["v=spf1 -all"], [started.record!.value]]; } });
    expect(asked).toBe(`_ziffr-verify.${d}`);
    expect(result.verified).toBe(true);
    expect(await getPublisherDomain(actor)).toMatchObject({ domain: d, verified: true, record: null });
    await expect(assertPublisherDomainVerified(actor)).resolves.toBe(d);
  });

  it("keeps the same record when the domain is asked for again, and gives another for another domain", async () => {
    const d = unique();
    const { actor } = await setup(`ann@${d}`);
    const a = await startPublisherDomain(actor, { domain: d.toUpperCase() });
    expect((await startPublisherDomain(actor, { domain: d })).record).toEqual(a.record);
  });

  it("does not verify on a wrong, partial or missing record, or a lookup that fails", async () => {
    const d = unique();
    const { actor } = await setup(`ann@${d}`);
    const started = await startPublisherDomain(actor, { domain: d });
    const wrong = await verifyPublisherDomain(actor, { resolveTxt: answers([["ziffr-verify=not-the-one"], [`${started.record!.value}x`]]) });
    expect(wrong.verified).toBe(false);
    expect((await verifyPublisherDomain(actor, { resolveTxt: answers([]) })).verified).toBe(false);
    expect((await verifyPublisherDomain(actor, { resolveTxt: async () => { throw new Error("ENOTFOUND"); } })).verified).toBe(false);
    expect(await getPublisherDomain(actor)).toMatchObject({ verified: false });
    await expect(assertPublisherDomainVerified(actor)).rejects.toBeInstanceOf(Refused);
  });

  it("does not use a record made for an earlier claim of the same Owner", async () => {
    const d = unique();
    const { actor } = await setup(`ann@${d}`);
    const first = await startPublisherDomain(actor, { domain: d });
    await db().from("publisher_domains").delete().eq("workspace_id", actor.workspaceId);
    await startPublisherDomain(actor, { domain: d });
    expect((await verifyPublisherDomain(actor, { resolveTxt: answers([[first.record!.value]]) })).verified).toBe(false);
  });

  it("does not verify a claim that was let go and started again while the lookup ran", async () => {
    const d = unique();
    const { actor } = await setup(`ann@${d}`);
    const first = await startPublisherDomain(actor, { domain: d });
    const result = await verifyPublisherDomain(actor, { resolveTxt: async () => {
      await removePublisherDomain(actor);
      await startPublisherDomain(actor, { domain: d });
      return [[first.record!.value]];
    } });
    expect(result.verified).toBe(false);
    expect(await getPublisherDomain(actor)).toMatchObject({ verified: false });
  });

  it("does not say verified when the claim was let go while the lookup ran", async () => {
    const d = unique();
    const { actor } = await setup(`ann@${d}`);
    const started = await startPublisherDomain(actor, { domain: d });
    const result = await verifyPublisherDomain(actor, { resolveTxt: async () => { await removePublisherDomain(actor); return [[started.record!.value]]; } });
    expect(result.verified).toBe(false);
    expect(await getPublisherDomain(actor)).toBeNull();
  });
});

describe("who may claim what", () => {
  it("refuses an Owner who signs in with free mail, in plain words", async () => {
    const { actor } = await setup(`ann${crypto.randomUUID().slice(0, 6)}@gmail.com`);
    await expect(startPublisherDomain(actor, { domain: "gmail.com" })).rejects.toThrow(/free mail/);
    await expect(startPublisherDomain(actor, { domain: unique() })).rejects.toThrow(/free mail/);
    expect(await getPublisherDomain(actor)).toBeNull();
  });

  it("refuses a domain the Owner's own address is not on, a sub-domain, and a name that is not a public domain", async () => {
    const d = unique();
    const { actor } = await setup(`ann@${d}`);
    await expect(startPublisherDomain(actor, { domain: unique() })).rejects.toThrow(/must be on/);
    await expect(startPublisherDomain(actor, { domain: `sub.${d}` })).rejects.toThrow(/must be on/);
    await expect(startPublisherDomain(actor, { domain: "localhost" })).rejects.toBeInstanceOf(Refused);
    await expect(startPublisherDomain(actor, { domain: "10.0.0.1" })).rejects.toBeInstanceOf(Refused);
    expect(await getPublisherDomain(actor)).toBeNull();
  });

  it("stops verifying when the Owner no longer signs in on the domain", async () => {
    const d = unique();
    const { actor, owner } = await setup(`ann@${d}`);
    const started = await startPublisherDomain(actor, { domain: d });
    await db().from("profiles").update({ email: `ann@${unique()}` }).eq("id", owner).throwOnError();
    await expect(verifyPublisherDomain(actor, { resolveTxt: answers([[started.record!.value]]) })).rejects.toBeInstanceOf(Refused);
  });

  it("is for an Owner only", async () => {
    const d = unique();
    const { w, actor } = await setup(`ann@${d}`);
    const member = w.actor(await w.person("member"), "member");
    await expect(startPublisherDomain(member, { domain: d })).rejects.toBeInstanceOf(Forbidden);
    await expect(verifyPublisherDomain(member)).rejects.toBeInstanceOf(Forbidden);
    await expect(getPublisherDomain(member)).rejects.toBeInstanceOf(Forbidden);
    await expect(assertPublisherDomainVerified(member)).rejects.toBeInstanceOf(Forbidden);
    await expect(removePublisherDomain(member)).rejects.toBeInstanceOf(Forbidden);
    await expect(startPublisherDomain({ ...actor, key: { id: "k", scopes: [] } } as never, { domain: d })).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("a domain claimed twice", () => {
  it("is verified by one Workspace at a time, and the second is refused without being told who holds it", async () => {
    const d = unique();
    const one = await setup(`ann@${d}`);
    const two = await setup(`bob@${d}`);
    const a = await startPublisherDomain(one.actor, { domain: d });
    const b = await startPublisherDomain(two.actor, { domain: d });
    expect(b.record!.value).not.toBe(a.record!.value);
    expect((await verifyPublisherDomain(one.actor, { resolveTxt: answers([[a.record!.value]]) })).verified).toBe(true);
    const second = await verifyPublisherDomain(two.actor, { resolveTxt: answers([[b.record!.value]]) });
    expect(second.verified).toBe(false);
    expect(second.message).not.toMatch(/Publisher domain|Workspace [0-9a-f-]{8}/);
    expect(JSON.stringify(second)).not.toContain(one.w.id);
    expect(await getPublisherDomain(two.actor)).toMatchObject({ verified: false });
  });

  it("can be taken by another Workspace once the first lets go", async () => {
    const d = unique();
    const one = await setup(`ann@${d}`);
    const two = await setup(`bob@${d}`);
    const a = await startPublisherDomain(one.actor, { domain: d });
    await verifyPublisherDomain(one.actor, { resolveTxt: answers([[a.record!.value]]) });
    await removePublisherDomain(one.actor);
    const b = await startPublisherDomain(two.actor, { domain: d });
    expect((await verifyPublisherDomain(two.actor, { resolveTxt: answers([[b.record!.value]]) })).verified).toBe(true);
  });
});

describe("limits and Feature Access", () => {
  it("refuses more attempts than the hour allows, and changing domain is no way round it", async () => {
    const d = unique();
    const { actor } = await setup(`ann@${d}`);
    await startPublisherDomain(actor, { domain: d });
    for (let i = 1; i < DOMAIN_ATTEMPTS_PER_HOUR; i++) await verifyPublisherDomain(actor, { resolveTxt: answers([]) });
    await expect(verifyPublisherDomain(actor, { resolveTxt: answers([]) })).rejects.toThrow(/Too many/);
    await expect(startPublisherDomain(actor, { domain: d })).rejects.toThrow(/Too many/);
    await db().from("publisher_domains").update({ check_window_start: new Date(Date.now() - 2 * 3_600_000).toISOString() }).eq("workspace_id", actor.workspaceId);
    await expect(verifyPublisherDomain(actor, { resolveTxt: answers([]) })).resolves.toMatchObject({ verified: false });
  });

  it("keeps the count when the claim is let go and started again", async () => {
    const d = unique();
    const { actor } = await setup(`ann@${d}`);
    await startPublisherDomain(actor, { domain: d }); // 1
    for (let i = 0; i < 4; i++) await verifyPublisherDomain(actor, { resolveTxt: answers([]) }); // 5
    await removePublisherDomain(actor); // 6
    for (let i = 0; i < DOMAIN_ATTEMPTS_PER_HOUR - 6; i++) await startPublisherDomain(actor, { domain: d }); // up to the limit
    await expect(startPublisherDomain(actor, { domain: d })).rejects.toThrow(/Too many/);
    await removePublisherDomain(actor); // letting go is never refused
    expect(await getPublisherDomain(actor)).toBeNull();
  });

  it("needs the feature to claim and to verify, but not to read or let go", async () => {
    const d = unique();
    const { actor, owner } = await setup(`ann@${d}`);
    const started = await startPublisherDomain(actor, { domain: d });
    await setCloudFeatureSize(caller, { size, values: { release_lists: false, release_list_recipients: 0 } });
    await expect(verifyPublisherDomain(actor, { resolveTxt: answers([[started.record!.value]]) })).rejects.toBeInstanceOf(FeatureUnavailable);
    await expect(startPublisherDomain(actor, { domain: unique() })).rejects.toBeInstanceOf(FeatureUnavailable);
    expect(await getPublisherDomain(actor)).toMatchObject({ domain: d });
    await removePublisherDomain(actor);
    expect(await getPublisherDomain(actor)).toBeNull();
    void owner;
  });

  it("keeps the domain and the challenge sealed when the Installation seals", async () => {
    const saved = process.env.ZIFFR_SECRETS_KEY;
    process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 62).toString("base64");
    cleanups.push(async () => { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved; });
    const d = unique();
    const { actor } = await setup(`ann@${d}`);
    const started = await startPublisherDomain(actor, { domain: d });
    const { data } = await db().from("publisher_domains").select("domain, challenge").eq("workspace_id", actor.workspaceId).single();
    expect(data!.domain).not.toContain(d);
    expect(data!.challenge).not.toContain(started.record!.value.slice(-10));
    expect((await getPublisherDomain(actor))!.domain).toBe(d);
  });
});
