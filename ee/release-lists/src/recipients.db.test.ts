// The Recipient reader against the real database (spec 0081, ticket #1711): inviting (domain, cap, count), the link (once,
// expiring, browser-bound), reading only Releases, the cutoff at revocation, hiding, erasing, confirming, and that no person's
// function accepts a Recipient. Written for CI; not run where it was written.
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { startPublisherDomain, verifyPublisherDomain } from "./publisher-domain";
import { addMetricToReleaseList, createReleaseList, publishRelease } from "./release-lists";
import { confirmRelease, recipientFromSession, recipientLists, redeemRecipientLink, requestRecipientLink, signInWithRecipientLink, whyLinkFailed } from "./recipient-reader";
import { eraseRecipientData, hideRecipientView, inviteRecipient, listRecipients, revokeRecipient } from "./recipients";
import { mailBlockMarks, mailboxKey } from "@ziffr/core/mail";
import { addressHashOf, exactHashOf, INVITES_PER_HOUR, secretHash } from "./recipient-rules";
import { sealRow } from "@ziffr/core/sealed-columns";

// A key made at run time: nothing here looks like a secret, and the value is never read as one.
const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
// The stop link of an invitation is signed with a key from the Installation (the job secret where there is no secrets key); without one no mail goes out.
let savedJobSecret: string | undefined;
// sendMail refuses unless mail is set up, even with a test transport (as in the other database tests that send).
const MAIL_ENV = { ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const savedMail: Record<string, string | undefined> = {};
beforeEach(() => {
  delete process.env.ZIFFR_CLOUD_KEY;
  savedJobSecret = process.env.ZIFFR_JOB_SECRET;
  process.env.ZIFFR_JOB_SECRET = randomBytes(32).toString("base64url");
  for (const [k, v] of Object.entries(MAIL_ENV)) { savedMail[k] = process.env[k]; process.env[k] = v; }
  size = `Size ${crypto.randomUUID().slice(0, 8)}`;
});
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  if (savedJobSecret === undefined) delete process.env.ZIFFR_JOB_SECRET; else process.env.ZIFFR_JOB_SECRET = savedJobSecret;
  for (const [k, v] of Object.entries(savedMail)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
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

describe("a Workspace that holds what goes out", () => {
  it("keeps its own invitation pending when the address signs in and reads elsewhere", async () => {
    const quiet = await setup();
    const held = await inviteRecipient(quiet.actor, quiet.list.id, "h@x.com", quiet.deps);
    const open = await setup();
    await db().from("workspaces").update({ hold_sending: true }).eq("id", quiet.w.id).throwOnError();
    const { actor } = await signedIn(open, "h@x.com");
    await recipientLists(actor);
    const { data } = await db().from("release_list_recipients").select("status").eq("id", held.id).single().throwOnError();
    expect(data!.status).toBe("pending");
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
    expect(await whyLinkFailed(code, asked.nonce)).toBe("used");
  });

  it("is sent even where the address is under a Mail Block: the Recipient just asked for it", async () => {
    const s = await setup();
    const who = `blocked-${crypto.randomUUID().slice(0, 8)}@x.com`;
    await inviteRecipient(s.actor, s.list.id, who, s.deps);
    const marks = mailBlockMarks(who);
    await db().from("mail_blocks").insert({ address_hash: marks.complaint, reason: "complaint" }).throwOnError();
    cleanups.push(async () => { await db().from("mail_blocks").delete().eq("address_hash", marks.complaint); });
    sent.length = 0;
    await requestRecipientLink(who, { network: null, base: s.deps.base, transport });
    await expect.poll(() => sent.map((m) => m.to)).toEqual([who]);
  });

  it("says no longer works, not used, when this very use of the link found access ended", async () => {
    const s = await setup();
    const inv = await inviteRecipient(s.actor, s.list.id, "a@x.com", s.deps);
    const asked = await requestRecipientLink("a@x.com", { network: null, base: s.deps.base, transport });
    await new Promise((r) => setTimeout(r, 50));
    const code = sent.filter((m) => m.to === "a@x.com").at(-1)!.text.match(/#([A-Za-z0-9_-]{43})/)![1]!;
    await revokeRecipient(s.actor, inv.id);
    await hideRecipientView(s.actor, inv.id);
    expect(await signInWithRecipientLink(code, asked.nonce)).toEqual({ failed: "gone" });
    // The link is used up now, and a second try says so; a stranger's value still hears only "gone".
    expect(await signInWithRecipientLink(code, asked.nonce)).toEqual({ failed: "used" });
    expect(await signInWithRecipientLink(code, "z".repeat(43))).toEqual({ failed: "gone" });
  });

  it("does not work after it expired, and says the same for an address that was never invited", async () => {
    const s = await setup();
    await inviteRecipient(s.actor, s.list.id, "a@x.com", s.deps);
    const asked = await requestRecipientLink("a@x.com", { network: null, base: s.deps.base, transport });
    await new Promise((r) => setTimeout(r, 50));
    const code = sent.filter((m) => m.to === "a@x.com").at(-1)!.text.match(/#([A-Za-z0-9_-]{43})/)![1]!;
    await db().from("recipient_sign_ins").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("code_hash", secretHash(code));
    expect(await redeemRecipientLink(code, asked.nonce)).toBeNull();
    expect(await whyLinkFailed(code, asked.nonce)).toBe("expired");
    expect(await whyLinkFailed(code, "z".repeat(43))).toBe("gone");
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

describe("erasing is scoped to the Workspace it is asked in", () => {
  it("leaves the same address on the Owner's list in another Workspace", async () => {
    const s = await setup();
    const other = await workspace("Recipients two");
    cleanups.push(other.cleanup);
    await db().from("memberships").insert({ workspace_id: other.id, user_id: s.owner, role: "owner" }).throwOnError();
    const listId = crypto.randomUUID();
    await db().from("release_lists").insert(await sealRow("release_lists", other.id, { id: listId, workspace_id: other.id, owner_id: s.owner, name: "Elsewhere" })).throwOnError();
    const address = "same@x.com";
    const elsewhere = crypto.randomUUID();
    await db().from("release_list_recipients").insert(await sealRow("release_list_recipients", other.id, {
      id: elsewhere, workspace_id: other.id, list_id: listId, email: address, address_hash: addressHashOf(address), exact_hash: exactHashOf(address),
      status: "active", activated_at: new Date().toISOString(), invited_mail_at: new Date().toISOString(), invited_by: s.owner,
    })).throwOnError();
    const here = await inviteRecipient(s.actor, s.list.id, address, s.deps);
    expect(await eraseRecipientData(s.actor, here.id)).toBe(1);
    expect((await db().from("release_list_recipients").select("id").eq("id", here.id)).data).toHaveLength(0);
    expect((await db().from("release_list_recipients").select("id").eq("id", elsewhere)).data).toHaveLength(1);
  });
});

describe("the invitation mail to strangers", () => {
  it("is limited per hour by a ledger that erasing a Recipient never frees", async () => {
    const s = await setup(100);
    for (let i = 0; i < INVITES_PER_HOUR; i++) {
      const inv = await inviteRecipient(s.actor, s.list.id, `erase-${i}@x.com`, s.deps);
      await eraseRecipientData(s.actor, inv.id);
    }
    await expect(inviteRecipient(s.actor, s.list.id, "one-more@x.com", s.deps)).rejects.toBeInstanceOf(Refused);
    expect((await listRecipients(s.actor, s.list.id))).toEqual([]);
  });

  it("carries the one-click stop link, and sends nothing to an address that asked not to be invited again", async () => {
    const s = await setup();
    const before = sent.length;
    await inviteRecipient(s.actor, s.list.id, "stop-me@x.com", s.deps);
    expect(sent.at(-1)!.text).toContain("/api/unsubscribe/invitations/");
    await db().from("invitation_stops").insert({ address_key: mailboxKey("stopped@x.com") }).throwOnError();
    const sentBefore = sent.length;
    // A +tag variant is the same mailbox for a stop; the answer says no more than a mail that did not go out.
    await expect(inviteRecipient(s.actor, s.list.id, "stopped+a@x.com", s.deps)).resolves.toMatchObject({ sent: false });
    expect(sent.length).toBe(sentBefore);
    expect(sent.length).toBe(before + 1);
    await db().from("invitation_stops").delete().eq("address_key", mailboxKey("stopped@x.com"));
  });

  it("counts the mail in a ledger that holds no readable address", async () => {
    const s = await setup();
    const inv = await inviteRecipient(s.actor, s.list.id, "ledger@x.com", s.deps);
    await eraseRecipientData(s.actor, inv.id);
    const rows = await db().from("recipient_invitation_emails").select("*").eq("workspace_id", s.actor.workspaceId);
    expect(rows.data).toHaveLength(1);
    expect(JSON.stringify(rows.data)).not.toContain("ledger@x.com");
  });

  it("cannot be pushed past the cap by invitations at once", async () => {
    const s = await setup(2);
    const results = await Promise.allSettled(["p1", "p2", "p3", "p4", "p5"].map((n) => inviteRecipient(s.actor, s.list.id, `${n}@x.com`, s.deps)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect((await listRecipients(s.actor, s.list.id))).toHaveLength(2);
  });
});

describe("who a Recipient is", () => {
  it("is the exact address: a +tag variant is another Recipient, and the link goes to the address typed", async () => {
    const s = await setup();
    await inviteRecipient(s.actor, s.list.id, "ann@x.com", s.deps);
    await requestRecipientLink("ann+news@x.com", { network: null, base: s.deps.base, transport });
    await new Promise((r) => setTimeout(r, 50));
    expect(sent.filter((m) => m.to === "ann+news@x.com" && m.text.includes("/r/in#"))).toHaveLength(0);
    await inviteRecipient(s.actor, s.list.id, "ann+news@x.com", s.deps);
    expect((await listRecipients(s.actor, s.list.id))).toHaveLength(2);
    await requestRecipientLink("ann+news@x.com", { network: null, base: s.deps.base, transport });
    await new Promise((r) => setTimeout(r, 50));
    expect(sent.filter((m) => m.to === "ann+news@x.com" && m.text.includes("/r/in#"))).toHaveLength(1);
  });
});

describe("asking for links", () => {
  it("keeps the waiting links, so nobody can lock a Recipient out by asking", async () => {
    const s = await setup();
    await inviteRecipient(s.actor, s.list.id, "a@x.com", s.deps);
    const asks = [];
    for (let i = 0; i < 3; i++) {
      asks.push(await requestRecipientLink("a@x.com", { network: null, base: s.deps.base, transport }));
      await new Promise((r) => setTimeout(r, 80));
    }
    const codes = sent.filter((m) => m.to === "a@x.com" && m.text.includes("/r/in#")).map((m) => m.text.match(/#([A-Za-z0-9_-]{43})/)![1]!);
    expect(codes.length).toBeGreaterThanOrEqual(3);
    expect(await redeemRecipientLink(codes.at(-3)!, asks[0]!.nonce)).not.toBeNull();
    expect(await redeemRecipientLink(codes.at(-1)!, asks[2]!.nonce)).not.toBeNull();
  });

  it("deletes sign-in links and sessions that expired more than a day ago", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const long = new Date(Date.now() - 3 * 86_400_000).toISOString();
    await db().from("recipient_sessions").update({ expires_at: long }).eq("token_hash", secretHash(a.session));
    await requestRecipientLink("a@x.com", { network: null, base: s.deps.base, transport });
    await new Promise((r) => setTimeout(r, 100));
    expect((await db().from("recipient_sessions").select("token_hash").eq("token_hash", secretHash(a.session))).data).toEqual([]);
  });
});

describe("hiding everything", () => {
  it("hides every revoked invitation of the address on the list, also an earlier one", async () => {
    const s = await setup();
    const first = await signedIn(s, "a@x.com");
    await revokeRecipient(s.actor, first.inv.id);
    const again = await inviteRecipient(s.actor, s.list.id, "a@x.com", s.deps);
    await revokeRecipient(s.actor, again.id, { hideEverything: true });
    const rows = await db().from("release_list_recipients").select("hidden_at").eq("list_id", s.list.id);
    expect(rows.data!.every((r) => r.hidden_at !== null)).toBe(true);
    expect(await recipientLists(first.actor)).toEqual([]);
  });

  it("hides them all from the one hide button too", async () => {
    const s = await setup();
    // An address of its own: the ledger of invitation mails (a daily limit per address) is never cleaned, so a shared "a@x.com"
    // can be over its limit in a long shard, and the second invitation then makes no row (the hide finds none: Forbidden).
    const address = `a-${crypto.randomUUID()}@x.com`;
    const first = await signedIn(s, address);
    await revokeRecipient(s.actor, first.inv.id);
    const again = await inviteRecipient(s.actor, s.list.id, address, s.deps);
    await revokeRecipient(s.actor, again.id);
    await hideRecipientView(s.actor, again.id);
    expect(await recipientLists(first.actor)).toEqual([]);
  });
});

describe("confirming a number whose Metric is gone", () => {
  it("is refused", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    await db().from("metrics").delete().eq("id", s.metric.id);
    await expect(confirmRelease(a.actor, s.release.id)).rejects.toBeInstanceOf(Refused);
  });
});
