// Release notices against the real database (spec 0081, ticket #1712): one notice per Recipient per Release, the budget in its
// own ledger, a lapsed Owner, a stopped address, erasure that does not reset the budget, and what a notice contains. Written
// for CI; not run where it was written.
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { mailboxKey } from "@ziffr/core/mail";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { startPublisherDomain, verifyPublisherDomain } from "./publisher-domain";
import { addMetricToReleaseList, createReleaseList, publishRelease, withdrawRelease } from "./release-lists";
import { eraseRecipientData, inviteRecipient, revokeRecipient } from "./recipients";
import { forgetLiveDomainChecks, getReleaseNoticeStatus, publishReleaseAndNotify, sendReleaseNotices } from "./release-notices";
import { NOTICE_FLOOR, NOTICES_PER_ADDRESS_PER_DAY, NOTICES_PER_RECIPIENT } from "./notice-rules";
import { addressHashOf, exactHashOf } from "./recipient-rules";

// A key made at run time: nothing here looks like a secret, and the value is never read as one.
const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
let savedJobSecret: string | undefined;
// sendMail refuses unless mail is set up, even with a test transport.
const MAIL_ENV = { ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const savedMail: Record<string, string | undefined> = {};
// The notice ledger outlives Workspaces on purpose, so a mailbox shared by tests would reach its daily cap: each test gets its own addresses.
let runId = "";
const addr = (local: string) => `${local}-${runId}@x.com`;
beforeEach(() => {
  runId = crypto.randomUUID().slice(0, 8);
  delete process.env.ZIFFR_CLOUD_KEY;
  savedJobSecret = process.env.ZIFFR_JOB_SECRET;
  process.env.ZIFFR_JOB_SECRET = randomBytes(32).toString("base64url");
  for (const [k, v] of Object.entries(MAIL_ENV)) { savedMail[k] = process.env[k]; process.env[k] = v; }
  size = `Size ${crypto.randomUUID().slice(0, 8)}`;
  sent.length = 0;
  forgetLiveDomainChecks();
});
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  if (savedJobSecret === undefined) delete process.env.ZIFFR_JOB_SECRET; else process.env.ZIFFR_JOB_SECRET = savedJobSecret;
  for (const [k, v] of Object.entries(savedMail)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});

const sent: { to: string; subject: string; text: string; unsubscribe?: string; html?: string }[] = [];
const transport = async (m: { to: string; subject: string; text: string; unsubscribe?: string; html?: string }) => { sent.push(m); return { messageId: "x" }; };
const noticesTo = (to: string) => sent.filter((m) => m.to === to && !m.subject.includes("shares numbers"));

/** An Owner with a verified domain, a list holding one released Metric (value 12, kept out of every notice). */
async function setup() {
  // Letters only: a hex slice can hold a standalone number (12) that the "no number leaks" pattern would match.
  const domain = `acme-${[...crypto.randomUUID().replace(/-/g, "").slice(0, 8)].map((c) => String.fromCharCode(97 + (parseInt(c, 16) % 26))).join("")}.com`;
  const w = await workspace("Notices");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  await db().from("profiles").update({ email: `ann@${domain}` }).eq("id", owner).throwOnError();
  process.env.ZIFFR_CLOUD_KEY = KEY;
  await setCloudFeatureSize(caller, { size, values: { release_lists: true, release_list_recipients: 100 } });
  await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
  const actor = w.actor(owner, "owner");
  const started = await startPublisherDomain(actor, { domain });
  let records: string[][] = [[started.record!.value]];
  await verifyPublisherDomain(actor, { resolveTxt: async () => records });
  const metric = await w.metric(owner, { name: "Surcharge" });
  await w.value(metric.id, "2026-01-01", 12);
  const list = await createReleaseList(actor, { name: "Prices" });
  await addMetricToReleaseList(actor, list.id, metric.id, true);
  const release = await publishRelease(actor, list.id, metric.id, "First");
  const deps = { base: "https://ziffr.test", resolveTxt: async () => records, transport };
  return { w, owner, actor, list, metric, release, deps, domain, dropRecord: () => { records = []; } };
}

/** Invites an address and makes it active, as signing in does. */
async function active(s: Awaited<ReturnType<typeof setup>>, address: string) {
  const inv = await inviteRecipient(s.actor, s.list.id, address, s.deps);
  await db().from("release_list_recipients").update({ status: "active", activated_at: new Date().toISOString() }).eq("id", inv.id).throwOnError();
  return inv;
}

describe("what the Owner is told", () => {
  it("counts invited Recipients who have not signed in on their own, and names a failed lookup", async () => {
    const s = await setup();
    await active(s, addr("a"));
    await inviteRecipient(s.actor, s.list.id, addr("p1"), s.deps);
    await inviteRecipient(s.actor, s.list.id, addr("p2"), s.deps);
    expect(await getReleaseNoticeStatus(s.actor, s.release.id)).toMatchObject({ sent: 0, waiting: 1, unsignedIn: 2, lapsed: null });
    const broken = { ...s.deps, resolveTxt: async () => { throw new Error("timeout"); } };
    forgetLiveDomainChecks();
    expect(await sendReleaseNotices(s.actor, s.release.id, broken)).toMatchObject({ lapsed: "lookup", sent: 0 });
    forgetLiveDomainChecks();
    expect(await sendReleaseNotices(s.actor, s.release.id, { ...s.deps, resolveTxt: async () => [] })).toMatchObject({ lapsed: "domain", sent: 0 });
  });

  it("publishing the same number for the same period again returns the Release unchanged and tells nobody", async () => {
    const s = await setup();
    await active(s, addr("a"));
    await sendReleaseNotices(s.actor, s.release.id, s.deps);
    const again = await publishReleaseAndNotify(s.actor, s.list.id, s.metric.id, "Same", s.deps);
    expect(again).toMatchObject({ id: s.release.id, version: 1, unchanged: true, notices: null });
    expect(noticesTo(addr("a"))).toHaveLength(1);
  });
});

describe("one notice per Recipient per Release", () => {
  it("tells each active Recipient once, however often it runs, and never a pending or revoked one", async () => {
    const s = await setup();
    await active(s, addr("a"));
    const rev = await active(s, addr("b"));
    await revokeRecipient(s.actor, rev.id);
    await inviteRecipient(s.actor, s.list.id, addr("pending"), s.deps);
    const first = await sendReleaseNotices(s.actor, s.release.id, s.deps);
    expect(first).toMatchObject({ lapsed: null, sent: 1, held: 0, failed: 0 });
    await sendReleaseNotices(s.actor, s.release.id, s.deps);
    expect(noticesTo(addr("a"))).toHaveLength(1);
    expect(noticesTo(addr("b"))).toHaveLength(0);
    expect(noticesTo(addr("pending"))).toHaveLength(0);
    const rows = await db().from("release_notices").select("exact_hash").eq("release_id", s.release.id);
    expect(rows.data).toHaveLength(1);
    expect(await getReleaseNoticeStatus(s.actor, s.release.id)).toMatchObject({ sent: 1, waiting: 0, lapsed: null });
  });

  it("tells again for a new Release, not for the same one, and publishing with notices sends them", async () => {
    const s = await setup();
    await active(s, addr("a"));
    await sendReleaseNotices(s.actor, s.release.id, s.deps);
    await s.w.value(s.metric.id, "2026-02-01", 13);
    const second = await publishReleaseAndNotify(s.actor, s.list.id, s.metric.id, "Changed", s.deps);
    expect(second.notices).toMatchObject({ sent: 1 });
    expect(noticesTo(addr("a"))).toHaveLength(2);
  });

  it("is for the Owner only, and tells nobody about a withdrawn Release", async () => {
    const s = await setup();
    await active(s, addr("a"));
    const member = await s.w.person("member");
    await expect(sendReleaseNotices(s.w.actor(member, "member"), s.release.id, s.deps)).rejects.toBeInstanceOf(Forbidden);
    await withdrawRelease(s.actor, s.release.id, "Wrong");
    await expect(sendReleaseNotices(s.actor, s.release.id, s.deps)).rejects.toThrow();
    expect(noticesTo(addr("a"))).toHaveLength(0);
  });
});

describe("what a notice contains", () => {
  it("names the verified domain and the list, links only to /r, carries the stop link and no value", async () => {
    const s = await setup();
    await active(s, addr("a"));
    await sendReleaseNotices(s.actor, s.release.id, s.deps);
    const [m] = noticesTo(addr("a"));
    expect(m.text).toContain(`From ${s.domain}, verified.`);
    expect(m.text).toContain("https://ziffr.test/r");
    // The mail composer adds an HTML part made from the same text: it may link only to /r, the stop link and its own inline logo.
    const hrefs = [...(m.html ?? "").matchAll(/(?:href|src)="([^"]+)"/g)].map((x) => x[1]!.replace(/&amp;/g, "&"));
    expect(hrefs.filter((h) => !h.startsWith("cid:") && h !== "https://ziffr.test/r" && h !== m.unsubscribe)).toEqual([]);
    expect(m.unsubscribe).toMatch(/^https:\/\/ziffr\.test\/api\/unsubscribe\/invitations\//);
    const links = (m.text.match(/https?:\/\/[^\s<>)]+/g) ?? []).filter((l) => l !== "https://ziffr.test/r" && l !== m.unsubscribe);
    expect(links).toEqual([]);
    // The stop link holds a random token that can contain "12" between letters, so it is taken out before the "no value" check
    // (the link itself is checked above); the date and the words of the notice stay inside the check.
    const withoutStopLink = m.text.split(m.unsubscribe!).join("");
    expect(withoutStopLink).not.toMatch(/(?<![\d-])12(?![\d-])|Surcharge|#[A-Za-z0-9_-]{43}|confirm\?/);
  });
});

describe("the budget", () => {
  it("holds a notice once the Owner's day is used up, says so, and does not use the Workspace's Sending Limit", async () => {
    const s = await setup();
    await active(s, addr("a"));
    const budget = NOTICE_FLOOR + NOTICES_PER_RECIPIENT * 1;
    await db().from("release_notice_emails").insert(Array.from({ length: budget }, () => ({ workspace_id: s.w.id, owner_id: s.owner, mailbox_hash: addressHashOf(`other${crypto.randomUUID()}@y.com`) }))).throwOnError();
    const run = await sendReleaseNotices(s.actor, s.release.id, s.deps);
    expect(run).toMatchObject({ sent: 0, held: 1 });
    expect(noticesTo(addr("a"))).toHaveLength(0);
    expect(await getReleaseNoticeStatus(s.actor, s.release.id)).toMatchObject({ sent: 0, waiting: 1 });
    const limitLedger = await db().from("recipient_invitation_emails").select("id", { count: "exact", head: true }).eq("workspace_id", s.w.id).gt("sent_at", new Date(Date.now() - 60_000).toISOString());
    expect(limitLedger.count).toBe(1); // only the invitation of a@x.com; notices add nothing there
    // Room again (a day later): the held notice goes on the next run.
    await db().from("release_notice_emails").delete().eq("owner_id", s.owner).throwOnError();
    expect(await sendReleaseNotices(s.actor, s.release.id, s.deps)).toMatchObject({ sent: 1 });
  });

  it("caps the notices one mailbox gets in a day", async () => {
    const s = await setup();
    await active(s, addr("a"));
    await db().from("release_notice_emails").insert(Array.from({ length: NOTICES_PER_ADDRESS_PER_DAY }, () => ({ workspace_id: s.w.id, owner_id: null, mailbox_hash: addressHashOf(addr("a")) }))).throwOnError();
    expect(await sendReleaseNotices(s.actor, s.release.id, s.deps)).toMatchObject({ sent: 0, held: 1 });
  });

  it("is not reset by erasing the Recipient or by a Workspace that goes", async () => {
    const s = await setup();
    const inv = await active(s, addr("a"));
    await sendReleaseNotices(s.actor, s.release.id, s.deps);
    const count = async () => (await db().from("release_notice_emails").select("id", { count: "exact", head: true }).eq("mailbox_hash", addressHashOf(addr("a")))).count;
    expect(await count()).toBe(1);
    await eraseRecipientData(s.actor, inv.id);
    expect(await count()).toBe(1);
    expect((await db().from("release_notices").select("id").eq("release_id", s.release.id)).data).toEqual([]);
    await s.w.cleanup();
    cleanups.length = 0;
    expect(await count()).toBe(1);
    await db().from("release_notice_emails").delete().eq("mailbox_hash", addressHashOf(addr("a")));
  });

  it("leaves a stopped address alone, and the Owner sees only that it waits", async () => {
    const s = await setup();
    await active(s, addr("a"));
    await db().from("invitation_stops").upsert({ address_key: mailboxKey(addr("a")) }).throwOnError();
    cleanups.push(async () => { await db().from("invitation_stops").delete().eq("address_key", mailboxKey(addr("a"))); });
    expect(await sendReleaseNotices(s.actor, s.release.id, s.deps)).toMatchObject({ sent: 0, held: 1 });
    expect(noticesTo(addr("a"))).toHaveLength(0);
  });
});

describe("who is told", () => {
  it("never tells an active Recipient whose invitation mail was held, and tells one whose invitation was sent", async () => {
    const s = await setup();
    await active(s, addr("sent"));
    const held = await active(s, addr("held"));
    await db().from("release_list_recipients").update({ invited_mail_at: null }).eq("id", held.id).throwOnError();
    expect(await sendReleaseNotices(s.actor, s.release.id, s.deps)).toMatchObject({ sent: 1, held: 0 });
    expect(noticesTo(addr("sent"))).toHaveLength(1);
    expect(noticesTo(addr("held"))).toHaveLength(0);
    expect(await getReleaseNoticeStatus(s.actor, s.release.id)).toMatchObject({ sent: 1, waiting: 0 });
  });
});

describe("the Installation's address", () => {
  it("is refused with a user name, a path, a query, a fragment or http away from localhost; localhost http and https are fine", async () => {
    const s = await setup();
    await active(s, addr("a"));
    for (const base of ["https://ziffr.example@evil.test", "http://ziffr.test", "https://ziffr.test/app", "https://ziffr.test?x=1", "https://ziffr.test#x", "ftp://ziffr.test"]) {
      await expect(sendReleaseNotices(s.actor, s.release.id, { ...s.deps, base })).rejects.toThrow("The Installation's address is not set.");
    }
    expect(sent.filter((m) => !m.subject.includes("shares numbers"))).toHaveLength(0);
    expect(await sendReleaseNotices(s.actor, s.release.id, { ...s.deps, base: "http://localhost:3000/" })).toMatchObject({ sent: 1 });
  });
  it("is read from the configured site address when left out", async () => {
    const s = await setup();
    await active(s, addr("a"));
    await sendReleaseNotices(s.actor, s.release.id, { ...s.deps, base: undefined });
    expect(noticesTo(addr("a"))[0].text).toContain("https://ziffr.example.test/r");
  });
});

describe("the live check of the domain", () => {
  it("looks DNS up once for five minutes, and never keeps a failure", async () => {
    const s = await setup();
    await active(s, addr("a"));
    let lookups = 0;
    const real = s.deps.resolveTxt as (n: string) => Promise<string[][]>;
    const resolveTxt = async (n: string) => { lookups++; return real(n); };
    forgetLiveDomainChecks();
    await sendReleaseNotices(s.actor, s.release.id, { ...s.deps, resolveTxt });
    await sendReleaseNotices(s.actor, s.release.id, { ...s.deps, resolveTxt });
    expect(lookups).toBe(1);
    forgetLiveDomainChecks();
    s.dropRecord();
    const failing = { ...s.deps, resolveTxt: async (n: string) => { lookups++; return real(n); } };
    expect(await sendReleaseNotices(s.actor, s.release.id, failing)).toMatchObject({ lapsed: "domain" });
    expect(await sendReleaseNotices(s.actor, s.release.id, failing)).toMatchObject({ lapsed: "domain" });
    // The first found the record gone and un-verified the domain, so the second stops before any lookup.
    expect(lookups).toBe(2);
  });
});

describe("erasing a person", () => {
  it("leaves no notice row for the address, by erase_person as by the Owner's erasure", async () => {
    const s = await setup();
    await active(s, addr("gone"));
    await active(s, addr("other"));
    await sendReleaseNotices(s.actor, s.release.id, s.deps);
    const rows = async (a: string) => (await db().from("release_notices").select("id").eq("release_id", s.release.id).eq("exact_hash", exactHashOf(a))).data ?? [];
    expect(await rows(addr("gone"))).toHaveLength(1);
    // By erase_person: the person's address is the Recipient's, and they are no longer a member of anything.
    const ben = await s.w.person("member", { email: addr("gone") });
    await s.w.dropMember(ben);
    await db().rpc("erase_person", { p_person: ben, p_address: addr("gone"), p_mailbox: mailboxKey(addr("gone")), p_sign_in_key: "none", p_server_admins: [] }).throwOnError();
    expect(await rows(addr("gone"))).toHaveLength(0);
    // By the Owner's erasure.
    expect(await rows(addr("other"))).toHaveLength(1);
    const other = await db().from("release_list_recipients").select("id").eq("exact_hash", exactHashOf(addr("other"))).single();
    await eraseRecipientData(s.actor, other.data!.id as string);
    expect(await rows(addr("other"))).toHaveLength(0);
  });
});

describe("a lapsed Owner", () => {
  it("sends nothing and says so when the feature access has lapsed, and still reads the status", async () => {
    const s = await setup();
    await active(s, addr("a"));
    await setCloudFeatureSize(caller, { size, values: { release_lists: false, release_list_recipients: 100 } });
    expect(await sendReleaseNotices(s.actor, s.release.id, s.deps)).toEqual({ lapsed: "access", sent: 0, held: 0, failed: 0 });
    expect(noticesTo(addr("a"))).toHaveLength(0);
    expect(await getReleaseNoticeStatus(s.actor, s.release.id)).toMatchObject({ lapsed: "access", sent: 0 });
  });

  it("sends nothing when the domain's record is gone or the domain was let go", async () => {
    const s = await setup();
    await active(s, addr("a"));
    s.dropRecord();
    expect(await sendReleaseNotices(s.actor, s.release.id, s.deps)).toMatchObject({ lapsed: "domain", sent: 0 });
    expect(noticesTo(addr("a"))).toHaveLength(0);
    const { removePublisherDomain } = await import("./publisher-domain");
    await removePublisherDomain(s.actor);
    expect(await sendReleaseNotices(s.actor, s.release.id, s.deps)).toMatchObject({ lapsed: "domain" });
    expect(await getReleaseNoticeStatus(s.actor, s.release.id)).toMatchObject({ lapsed: "domain" });
    expect(sent.filter((m) => !m.subject.includes("shares numbers"))).toHaveLength(0);
  });
});
