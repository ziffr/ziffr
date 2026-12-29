// Import Links against the real database (spec 0081, ticket #1713): the CSV, fixed and latest, the cutoff, erasing, one Recipient
// never touching another's link, the secret never stored, the hourly limit, the Audit Log line. Written for CI; not run where it was written.
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { opened, workspace } from "@ziffr/core/test/db-fixtures";
import { startPublisherDomain, verifyPublisherDomain } from "./publisher-domain";
import { addMetricToReleaseList, createReleaseList, publishRelease, withdrawRelease } from "./release-lists";
import { recipientFromSession, redeemRecipientLink, requestRecipientLink } from "./recipient-reader";
import { eraseRecipientData, inviteRecipient, revokeRecipient } from "./recipients";
import { IMPORT_LINKS_PER_LIST, IMPORT_READS_PER_HOUR } from "./import-link-rules";
import { listImportLinks, makeImportLink, readImportLink, revokeImportLink } from "./import-links";
import { secretHash } from "./recipient-rules";

const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
let savedJobSecret: string | undefined;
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
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

async function setup() {
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.com`;
  const w = await workspace("Import links");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  await db().from("profiles").update({ email: `ann@${domain}` }).eq("id", owner).throwOnError();
  process.env.ZIFFR_CLOUD_KEY = KEY;
  await setCloudFeatureSize(caller, { size, values: { release_lists: true, release_list_recipients: 10 } });
  await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
  const actor = w.actor(owner);
  const started = await startPublisherDomain(actor, { domain });
  const records = [[started.record!.value]];
  await verifyPublisherDomain(actor, { resolveTxt: async () => records });
  const metric = await w.metric(owner, { name: "Surcharge" });
  await w.value(metric.id, "2026-11-01", 12);
  const list = await createReleaseList(actor, { name: "Prices" });
  await addMetricToReleaseList(actor, list.id, metric.id, true);
  const release = await publishRelease(actor, list.id, metric.id, "First");
  return { w, owner, actor, list, metric, release, deps: { base: "https://ziffr.test", resolveTxt: async () => records, transport } };
}

/**
 * Invites an address and signs it in. The address is made new on each call: the invitation ledger and the sign-in limits
 * outlive a test's Workspace. The sign-in mail is sent by a deferred task, which is awaited here (#2529).
 */
async function signedIn(s: Awaited<ReturnType<typeof setup>>, name: string) {
  const address = `${crypto.randomUUID().slice(0, 8)}-${name}`;
  const inv = await inviteRecipient(s.actor, s.list.id, address, s.deps);
  const before = sent.length;
  let sending: Promise<void> | undefined;
  const asked = await requestRecipientLink(address, { network: null, base: s.deps.base, transport, defer: (task) => { sending = task(); } });
  expect(asked.problem).toBeNull();
  await sending;
  const code = sent.slice(before).find((m) => m.to === address)!.text.match(/#([A-Za-z0-9_-]{43})/)![1]!;
  const session = await redeemRecipientLink(code, asked.nonce);
  return { inv, actor: (await recipientFromSession(session))! };
}

/** A second Release: a later period with a new value. */
async function releaseAgain(s: Awaited<ReturnType<typeof setup>>, period: string, value: number) {
  await s.w.value(s.metric.id, period, value);
  return publishRelease(s.actor, s.list.id, s.metric.id, "Changed");
}

const csvOf = async (secret: string) => {
  const r = await readImportLink(secret);
  if (r.status !== "ok") throw new Error(`read: ${r.status}`);
  return r.csv.trim().split("\r\n").slice(1).map((l) => l.split(","));
};

describe("making and reading", () => {
  it("answers a CSV with the period as a full date, and keeps only the secret's hash", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const { secret } = await makeImportLink(a.actor, s.list.id, "fixed");
    const rows = await csvOf(secret);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.slice(0, 6)).toEqual(['"Surcharge"', '""', "2026-11-01", "12", "1", "current"]);
    const stored = (await db().from("release_import_links").select("*").eq("workspace_id", s.w.id)).data ?? [];
    expect(stored).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain(secret);
    expect(stored[0]!.token_hash).toBe(secretHash(secret));
  });

  it("a fixed link stays at its numbers and says a newer one is available; a latest link follows", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const fixed = await makeImportLink(a.actor, s.list.id, "fixed");
    const latest = await makeImportLink(a.actor, s.list.id, "latest");
    await wait();
    await releaseAgain(s, "2026-12-01", 13);
    expect((await csvOf(fixed.secret))[0]!.slice(2, 6)).toEqual(["2026-11-01", "12", "1", "newer available"]);
    expect((await csvOf(latest.secret))[0]!.slice(2, 6)).toEqual(["2026-12-01", "13", "2", "current"]);
  });

  it("gives no value for a withdrawn number", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const { secret } = await makeImportLink(a.actor, s.list.id, "latest");
    await withdrawRelease(s.actor, s.release.id, "Wrong");
    expect((await csvOf(secret))[0]!.slice(3, 6)).toEqual(["", "1", "withdrawn"]);
  });

  it("says unmaintained on a latest link, and not on a fixed one, once the Owner's access lapsed", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const latest = await makeImportLink(a.actor, s.list.id, "latest");
    const fixed = await makeImportLink(a.actor, s.list.id, "fixed");
    await setCloudFeatureSize(caller, { size, values: { release_lists: false, release_list_recipients: 10 } });
    expect((await csvOf(latest.secret))[0]![5]).toBe("unmaintained");
    expect((await csvOf(fixed.secret))[0]![5]).toBe("current");
  });

  it("says unmaintained on a latest link once the list's Owner is no longer an Owner of the Workspace", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const latest = await makeImportLink(a.actor, s.list.id, "latest");
    const other = await s.w.person("owner");
    expect(other).not.toBe(s.owner);
    await db().from("memberships").delete().eq("workspace_id", s.actor.workspaceId).eq("user_id", s.owner).throwOnError();
    expect((await csvOf(latest.secret))[0]![5]).toBe("unmaintained");
  });

  it("says unmaintained on a latest link of a list with no Owner left", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const latest = await makeImportLink(a.actor, s.list.id, "latest");
    await db().from("release_lists").update({ owner_id: null }).eq("id", s.list.id).throwOnError();
    expect((await csvOf(latest.secret))[0]![5]).toBe("unmaintained");
  });
});

describe("who may read", () => {
  it("answers one 404 for a made-up, malformed or stopped secret", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const { id, secret } = await makeImportLink(a.actor, s.list.id, "fixed");
    expect(await readImportLink(randomBytes(32).toString("base64url"))).toEqual({ status: "not_found" });
    expect(await readImportLink("short")).toEqual({ status: "not_found" });
    expect(await readImportLink(undefined)).toEqual({ status: "not_found" });
    await revokeImportLink(a.actor, id);
    expect(await readImportLink(secret)).toEqual({ status: "not_found" });
  });

  it("freezes at the cutoff of a revoked Recipient, shows nothing once erased", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const { secret } = await makeImportLink(a.actor, s.list.id, "latest");
    await wait();
    await revokeRecipient(s.actor, a.inv.id);
    await wait();
    await releaseAgain(s, "2026-12-01", 13);
    expect((await csvOf(secret))[0]!.slice(2, 6)).toEqual(["2026-11-01", "12", "1", "frozen"]);
    await expect(makeImportLink(a.actor, s.list.id, "fixed")).rejects.toBeInstanceOf(Forbidden);
    const b = await signedIn(s, "c@x.com");
    const own = await makeImportLink(b.actor, s.list.id, "fixed");
    await eraseRecipientData(s.actor, b.inv.id);
    expect(await readImportLink(own.secret)).toEqual({ status: "not_found" });
    expect(await db().from("release_import_links").select("id").eq("workspace_id", s.w.id).eq("token_hash", secretHash(own.secret))).toMatchObject({ data: [] });
  });

  it("lets one Recipient neither stop nor list another's link, nor make one on a list it is not on", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const b = await signedIn(s, "b@x.com");
    const mine = await makeImportLink(a.actor, s.list.id, "fixed");
    await expect(revokeImportLink(b.actor, mine.id)).rejects.toBeInstanceOf(Forbidden);
    expect(await listImportLinks(b.actor)).toEqual([]);
    expect(await listImportLinks(a.actor)).toHaveLength(1);
    expect((await readImportLink(mine.secret)).status).toBe("ok");
    const other = await createReleaseList(s.actor, { name: "Other" });
    await expect(makeImportLink(a.actor, other.id, "fixed")).rejects.toBeInstanceOf(Forbidden);
    await expect(makeImportLink(a.actor, s.list.id, "sideways")).rejects.toBeInstanceOf(Refused);
    await expect(makeImportLink({ recipient: true, addressHash: "x", anchorId: "y" } as never, "nope", "fixed")).rejects.toBeInstanceOf(Forbidden);
  });

  it("allows only a few links per list", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    for (let i = 0; i < IMPORT_LINKS_PER_LIST; i++) await makeImportLink(a.actor, s.list.id, "fixed");
    await expect(makeImportLink(a.actor, s.list.id, "fixed")).rejects.toBeInstanceOf(Refused);
  });

  it("holds the cap when the requests come at once", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const made = await Promise.allSettled(Array.from({ length: IMPORT_LINKS_PER_LIST + 4 }, () => makeImportLink(a.actor, s.list.id, "fixed")));
    expect(made.filter((m) => m.status === "fulfilled")).toHaveLength(IMPORT_LINKS_PER_LIST);
    expect(await listImportLinks(a.actor)).toHaveLength(IMPORT_LINKS_PER_LIST);
  });
});

describe("limits and the log", () => {
  it("refuses reads past the hourly limit", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const { id, secret } = await makeImportLink(a.actor, s.list.id, "fixed");
    await db().from("release_import_links").update({ window_started_at: new Date().toISOString(), window_reads: IMPORT_READS_PER_HOUR }).eq("id", id);
    expect(await readImportLink(secret)).toEqual({ status: "rate_limited" });
  });

  it("notes which program read it last, by a coarse label", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const { secret } = await makeImportLink(a.actor, s.list.id, "fixed");
    await readImportLink(secret, "Microsoft.Data.Mashup (https://go.microsoft.com/fwlink/?LinkID=304225)");
    expect((await listImportLinks(a.actor))[0]).toMatchObject({ lastReader: "excel" });
    expect(JSON.stringify(await listImportLinks(a.actor))).not.toContain("Mashup");
  });

  it("writes a line for making and stopping, without the secret or the address", async () => {
    const s = await setup();
    const a = await signedIn(s, "a@x.com");
    const { id, secret } = await makeImportLink(a.actor, s.list.id, "fixed");
    await revokeImportLink(a.actor, id);
    const events = await opened("audit_events", s.w.id, (await db().from("audit_events").select("id, kind, details").eq("workspace_id", s.w.id).like("kind", "release_import_link.%").order("id")).data, { dropId: true });
    expect(events!.map((e) => e.kind)).toEqual(["release_import_link.made", "release_import_link.revoked"]);
    expect(JSON.stringify(events)).not.toContain(secret);
    expect(JSON.stringify(events)).not.toContain("a@x.com"); // the end of the address signed in with
  });
});
