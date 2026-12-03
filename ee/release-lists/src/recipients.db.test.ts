// The Recipient reader against the real database (spec 0081, ticket #1711): inviting (domain, cap, count), the link (once,
// expiring, browser-bound), reading only Releases, the cutoff at revocation, hiding, erasing, confirming, and that no person's
// function accepts a Recipient. Written for CI; not run where it was written.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { startPublisherDomain, verifyPublisherDomain } from "./publisher-domain";
import { addMetricToReleaseList, createReleaseList, publishRelease } from "./release-lists";
import { confirmRelease, recipientFromSession, recipientLists, redeemRecipientLink, requestRecipientLink } from "./recipient-reader";
import { eraseRecipientData, hideRecipientView, inviteRecipient, listRecipients, revokeRecipient } from "./recipients";
import { secretHash } from "./recipient-rules";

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

const sent: { to: string; text: string }[] = [];
const transport = async (m: { to: string; text: string }) => { sent.push({ to: m.to, text: m.text }); return { messageId: "x" }; };

/** An Owner with a verified domain, a list holding one released Metric, and room for `cap` Recipients. */
async function setup(cap = 10) {
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.com`;
  const w = await workspace("Recipients");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  await db().from("profiles").update({ email: `ann@${domain}` }).eq("id", owner).throwOnError();
  process.env.ZIFFR_CLOUD_KEY = KEY;
  await setCloudFeatureSize(caller, { size, values: { release_lists: true, release_list_recipients: cap } });
  await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
  const actor = w.actor(owner);
  const started = await startPublisherDomain(actor, { domain });
  const records = [[started.record!.value]];
  await verifyPublisherDomain(actor, { resolveTxt: async () => records });
  const metric = await w.metric(owner, { name: "Surcharge" });
  await w.value(metric.id, "2026-01-01", 12);
  const list = await createReleaseList(actor, { name: "Prices" });
  await addMetricToReleaseList(actor, list.id, metric.id, true);
  const release = await publishRelease(actor, list.id, metric.id, "First");
  const deps = { base: "https://ziffr.test", resolveTxt: async () => records, transport };
  return { w, owner, actor, list, metric, release, deps, domain };
}

/** Invites an address and signs it in the way a browser does: asks for the link, takes its code from the mail, redeems it. */
async function signedIn(s: Awaited<ReturnType<typeof setup>>, address: string) {
  const inv = await inviteRecipient(s.actor, s.list.id, address, s.deps);
  const nonce = (await requestRecipientLink(address, { network: null, base: s.deps.base, transport })).nonce;
  await new Promise((r) => setTimeout(r, 50));
  const code = sent.filter((m) => m.to === address).at(-1)!.text.match(/#([A-Za-z0-9_-]{43})/)![1]!;
  const session = await redeemRecipientLink(code, nonce);
  return { inv, nonce, code, session: session!, actor: (await recipientFromSession(session))! };
}

describe("inviting", () => {
  it("needs a verified domain that is still proven in DNS", async () => {
    const s = await setup();
    await expect(inviteRecipient(s.actor, s.list.id, "bo@x.com", { ...s.deps, resolveTxt: async () => [["nothing"]] })).rejects.toBeInstanceOf(Refused);
    await expect(inviteRecipient(s.actor, s.list.id, "bo@x.com", { ...s.deps, resolveTxt: async () => { throw new Error("down"); } })).rejects.toBeInstanceOf(Refused);
    expect((await listRecipients(s.actor, s.list.id))).toEqual([]);
    const bare = await workspace("No domain");
    cleanups.push(bare.cleanup);
    const o = await bare.person("owner");
    await expect(inviteRecipient(bare.actor(o), s.list.id, "bo@x.com", s.deps)).rejects.toThrow();
  });

  it("counts distinct addresses, pending ones too, and refuses the one over the cap", async () => {
    const s = await setup(2);
    await inviteRecipient(s.actor, s.list.id, "a@x.com", s.deps);
    await inviteRecipient(s.actor, s.list.id, "b@x.com", s.deps);
    await expect(inviteRecipient(s.actor, s.list.id, "c@x.com", s.deps)).rejects.toBeInstanceOf(Refused);
    await expect(inviteRecipient(s.actor, s.list.id, "A@X.com", s.deps)).rejects.toBeInstanceOf(Refused);
    const second = await createReleaseList(s.actor, { name: "More" });
    await expect(inviteRecipient(s.actor, second.id, "a@x.com", s.deps)).resolves.toMatchObject({ sent: true });
  });

  it("is for an Owner only, and keeps working to revoke when the feature lapsed", async () => {
    const s = await setup();
    const member = await s.w.person("member");
    await expect(inviteRecipient(s.w.actor(member), s.list.id, "a@x.com", s.deps)).rejects.toBeInstanceOf(Forbidden);
    const { inv } = await signedIn(s, "a@x.com");
    await setCloudFeatureSize(caller, { size, values: { release_lists: false, release_list_recipients: 10 } });
    await expect(inviteRecipient(s.actor, s.list.id, "b@x.com", s.deps)).rejects.toThrow();
    await expect(revokeRecipient(s.actor, inv.id)).resolves.toBeUndefined();
  });
});

describe("the link", () => {
  it("works once, only with the asking browser's value, and stores only hashes", async () => {
    const s = await setup();
    await inviteRecipient(s.actor, s.list.id, "a@x.com", s.deps);
    const asked = await requestRecipientLink("a@x.com", { network: null, base: s.deps.base, transport });
    await new Promise((r) => setTimeout(r, 50));
    const code = sent.filter((m) => m.to === "a@x.com").at(-1)!.text.match(/#([A-Za-z0-9_-]{43})/)![1]!;
    expect(await redeemRecipientLink(code, "z".repeat(43))).toBeNull();
    const stored = await db().from("recipient_sign_ins").select("code_hash, nonce_hash").eq("code_hash", secretHash(code));
    expect(stored.data).toHaveLength(1);
    expect(await redeemRecipientLink(code, asked.nonce)).not.toBeNull();
    expect(await redeemRecipientLink(code, asked.nonce)).toBeNull();
  });

  it("does not work after it expired, and says the same for an address that was never invited", async () => {
    const s = await setup();
    await inviteRecipient(s.actor, s.list.id, "a@x.com", s.deps);
    const asked = await requestRecipientLink("a@x.com", { network: null, base: s.deps.base, transport });
    await new Promise((r) => setTimeout(r, 50));
    const code = sent.filter((m) => m.to === "a@x.com").at(-1)!.text.match(/#([A-Za-z0-9_-]{43})/)![1]!;
    await db().from("recipient_sign_ins").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("code_hash", secretHash(code));
    expect(await redeemRecipientLink(code, asked.nonce)).toBeNull();
    const before = sent.length;
    const unknown = await requestRecipientLink("nobody@x.com", { network: null, base: s.deps.base, transport });
    expect(unknown.problem).toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    expect(sent.length).toBe(before);
  });
});

describe("reading and confirming", () => {
  it("reads only Releases of its list, nothing of the Metric, and confirms once", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const lists = await recipientLists(a.actor);
    expect(lists).toHaveLength(1);
    expect(lists[0]!.numbers[0]!.current).toMatchObject({ metricName: "Surcharge", value: 12, version: 1 });
    expect(JSON.stringify(lists)).not.toContain(String(s.metric.id) + '"');
    const first = await confirmRelease(a.actor, s.release.id);
    const again = await confirmRelease(a.actor, s.release.id);
    expect(again.confirmedAt).toBe(first.confirmedAt);
    const count = await db().from("release_confirmations").select("id", { count: "exact", head: true }).eq("release_id", s.release.id);
    expect(count.count).toBe(1);
    const stranger = await signedIn({ ...s, list: await createReleaseList(s.actor, { name: "Other" }) }, "b@x.com");
    await expect(confirmRelease(stranger.actor, s.release.id)).rejects.toBeInstanceOf(Forbidden);
    expect((await listRecipients(s.actor, s.list.id))[0]!.confirmations).toBe(1);
  });

  it("is refused by every function written for people", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    await expect(createReleaseList(a.actor as never, { name: "x" })).rejects.toThrow();
    await expect(publishRelease(a.actor as never, s.list.id, s.metric.id, "x")).rejects.toThrow();
    await expect(inviteRecipient(a.actor as never, s.list.id, "c@x.com", s.deps)).rejects.toThrow();
  });
});

describe("the cutoff", () => {
  it("freezes the view at revocation: earlier Releases stay, later ones never show", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    await new Promise((r) => setTimeout(r, 20));
    await revokeRecipient(s.actor, a.inv.id);
    await new Promise((r) => setTimeout(r, 20));
    await db().from("metric_values").update({ value: 13 }).eq("metric_id", s.metric.id);
    await publishRelease(s.actor, s.list.id, s.metric.id, "Later");
    const lists = await recipientLists(a.actor);
    expect(lists[0]!.frozenAt).not.toBeNull();
    expect(lists[0]!.numbers[0]!.current).toMatchObject({ value: 12, version: 1 });
    await expect(confirmRelease(a.actor, s.release.id)).rejects.toBeInstanceOf(Forbidden);
  });

  it("shows nothing when the Owner hides everything, and nothing after an erasure", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    await revokeRecipient(s.actor, a.inv.id);
    await hideRecipientView(s.actor, a.inv.id);
    expect(await recipientLists(a.actor)).toEqual([]);
    const b = await signedIn(s, "b@x.com");
    await eraseRecipientData(s.actor, b.inv.id);
    expect(await recipientFromSession(b.session)).toBeNull();
    expect(await redeemRecipientLink(b.code, b.nonce)).toBeNull();
    expect((await db().from("release_confirmations").select("id").eq("recipient_id", b.inv.id)).data).toEqual([]);
  });

  it("can hide everything at revocation in one step", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    await revokeRecipient(s.actor, a.inv.id, { hideEverything: true });
    expect(await recipientLists(a.actor)).toEqual([]);
  });
});
