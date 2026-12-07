// Release Lists in a Trial Workspace against the real database: few Recipients across all its Owners, the trial's daily
// limits for their mail, and an ended trial that sends nothing and loses nothing.
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@ziffr/core/db";
import { featureAccess } from "@ziffr/core/feature-access";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { claimTrialReleaseMail } from "@ziffr/core/trial-release-lists";
import { startPublisherDomain, verifyPublisherDomain } from "./publisher-domain";
import { addMetricToReleaseList, createReleaseList, publishRelease } from "./release-lists";
import { sendReleaseNotices } from "./release-notices";
import { inviteRecipient, listRecipients } from "./recipients";

const cleanups: (() => Promise<void>)[] = [];
// Trials exist only on hosted Ziffr; the key is no secret, only long enough to say so.
const ENV = { ZIFFR_CLOUD_KEY: "k".repeat(40), ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test", ZIFFR_JOB_SECRET: randomBytes(32).toString("base64url"), ZIFFR_TRIAL_LIMIT_RELEASE_RECIPIENTS: "2", ZIFFR_TRIAL_LIMIT_MESSAGES_PER_DAY: "10" };
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const [k, v] of Object.entries(ENV)) { saved[k] = process.env[k]; process.env[k] = v; }
});
afterEach(async () => {
  for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  for (const c of cleanups.splice(0)) await c();
});

const sent: string[] = [];
const transport = async (m: { to: string }) => { sent.push(m.to); return { messageId: "x" }; };
const addr = (n: string) => `${n}-${randomBytes(4).toString("hex")}@x.com`;
const endsAt = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

async function setup() {
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.com`;
  const w = await workspace("Trial lists");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  await db().from("profiles").update({ email: `ann@${domain}` }).eq("id", owner).throwOnError();
  await db().from("workspaces").update({ trial_ends_at: endsAt(7) }).eq("id", w.id).throwOnError();
  const actor = w.actor(owner, "owner");
  const started = await startPublisherDomain(actor, { domain });
  const records = [[started.record!.value]];
  await verifyPublisherDomain(actor, { resolveTxt: async () => records });
  const metric = await w.metric(owner, { name: "Surcharge" });
  await w.value(metric.id, "2026-01-01", 12);
  const list = await createReleaseList(actor, { name: "Prices" });
  await addMetricToReleaseList(actor, list.id, metric.id, true);
  const release = await publishRelease(actor, list.id, metric.id, "First");
  const deps = { base: "https://ziffr.test", resolveTxt: async () => records, transport };
  const spend = (n: number) => db().from("trial_spent").insert({ trial: w.id, kind: "message", spent_at: new Date().toISOString(), n }).throwOnError();
  return { w, owner, actor, list, release, deps, spend };
}

/** Invites an address and makes it active, as signing in does. */
async function active(s: Awaited<ReturnType<typeof setup>>, address: string) {
  const inv = await inviteRecipient(s.actor, s.list.id, address, s.deps);
  await db().from("release_list_recipients").update({ status: "active", activated_at: new Date().toISOString() }).eq("id", inv.id).throwOnError();
  return inv;
}

describe("Release Lists in a Trial Workspace", () => {
  it("has the feature with the Trial Limit's Recipients, counted over all lists", async () => {
    const s = await setup();
    expect(await featureAccess(s.actor, "release_list_recipients")).toMatchObject({ value: 2, source: "trial" });
    await inviteRecipient(s.actor, s.list.id, addr("a"), s.deps);
    const second = await createReleaseList(s.actor, { name: "More" });
    await inviteRecipient(s.actor, second.id, addr("b"), s.deps);
    await expect(inviteRecipient(s.actor, second.id, addr("c"), s.deps)).rejects.toThrow("A trial can tell 2 Recipients");
  });

  it("is off with a limit of 0", async () => {
    const s = await setup();
    process.env.ZIFFR_TRIAL_LIMIT_RELEASE_RECIPIENTS = "0";
    await expect(inviteRecipient(s.actor, s.list.id, addr("a"), s.deps)).rejects.toThrow();
  });

  it("holds invitations and notices past the day's messages", async () => {
    const s = await setup();
    await active(s, addr("a"));
    await s.spend(9);
    const before = sent.length;
    expect(await inviteRecipient(s.actor, s.list.id, addr("b"), s.deps)).toMatchObject({ sent: false });
    expect(await sendReleaseNotices(s.actor, s.release.id, s.deps)).toMatchObject({ sent: 0, held: 1 });
    expect(sent.length).toBe(before);
  });

  it("sends nothing and deletes nothing once the trial has ended", async () => {
    const s = await setup();
    await active(s, addr("a"));
    await db().from("workspaces").update({ trial_ends_at: endsAt(-1) }).eq("id", s.w.id).throwOnError();
    const before = sent.length;
    await expect(inviteRecipient(s.actor, s.list.id, addr("b"), s.deps)).rejects.not.toBeUndefined();
    expect(await sendReleaseNotices(s.actor, s.release.id, s.deps)).toMatchObject({ lapsed: "access", sent: 0 });
    expect(await claimTrialReleaseMail(s.w.id, false)).toBe(false);
    expect(sent.length).toBe(before);
    expect(await listRecipients(s.actor, s.list.id)).toHaveLength(1);
  });

});
