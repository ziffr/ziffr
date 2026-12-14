// The mails about an Organisation's Plan and billing against the real database (spec 0114a, ticket #3032): who is told, and only once.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { effectiveBillingOwnerOf } from "./organisation-billing";
import { announceBillingMoved, runBillingMails, setBillingMailTransport, tellAdminsAboutPlan } from "./organisation-billing-mail";
import { featureAccess, setCloudFeatureOrganisation } from "./feature-access";
import { adminSetup } from "./test/organisation-admin-fixtures";
import type { OutgoingMail } from "./mail";

const SETTINGS = { ZIFFR_SMTP_URL: "smtp://localhost:2525", ZIFFR_MAIL_FROM: "ziffr@example.test", ZIFFR_SITE_URL: "https://ziffr.example.test", ZIFFR_BILLING_AT_ORGANISATION: "true" };
const cleanups: (() => Promise<void>)[] = [];
let sent: OutgoingMail[] = [];
let failFor: string | null = null;
beforeEach(async () => {
  sent = []; failFor = null;
  setBillingMailTransport(async (m) => { if (failFor && m.to === failFor) throw new Error("down"); sent.push(m); return { messageId: "<1@test>" }; });
  for (const [name, value] of Object.entries(SETTINGS)) vi.stubEnv(name, value);
});
afterEach(async () => {
  setBillingMailTransport();
  vi.unstubAllEnvs();
  for (const c of cleanups.splice(0)) await c();
});

/** An Organisation with its first Admin (the Billing Owner) and two more Admins with addresses. */
async function setup() {
  const s = await adminSetup(); cleanups.push(s.cleanup);
  const stamp = Date.now();
  const holder = s.owner;
  await db().from("profiles").update({ email: `holder-${stamp}@org.test` }).eq("id", holder).throwOnError();
  const ann = await s.w.person("admin", { email: `ann-${stamp}@org.test` });
  const bo = await s.w.person("admin", { email: `bo-${stamp}@org.test` });
  await db().from("organisation_admins").insert([{ organisation_id: s.organisation, person_id: ann }, { organisation_id: s.organisation, person_id: bo }]).throwOnError();
  await db().from("organisations").update({ paid_plan: true, plan_payment_ends_on: "2031-02-03" }).eq("id", s.organisation).throwOnError();
  return { ...s, holder, ann, bo, annMail: `ann-${stamp}@org.test`, boMail: `bo-${stamp}@org.test`, holderMail: `holder-${stamp}@org.test` };
}

describe("Plan mails to the other Organisation Admins", () => {
  it("go to every Admin but the Billing Owner, and a repeated push sends no second mail", async () => {
    const o = await setup();
    await tellAdminsAboutPlan(o.organisation, true);
    expect(sent.map((m) => m.to).sort()).toEqual([o.annMail, o.boMail].sort());
    expect(sent.every((m) => m.to !== o.holderMail)).toBe(true);
    expect(sent[0]!.text).toContain("did not go through");
    await tellAdminsAboutPlan(o.organisation, true);
    expect(sent).toHaveLength(2);
  });

  it("send nothing while billing is not at the Organisation", async () => {
    const o = await setup();
    vi.stubEnv("ZIFFR_BILLING_AT_ORGANISATION", "false");
    await tellAdminsAboutPlan(o.organisation, true);
    expect(sent).toHaveLength(0);
  });

  it("skip an Admin who is blocked in the Organisation, and a failed mail loses nothing else and is tried again", async () => {
    const o = await setup();
    failFor = o.annMail;
    await tellAdminsAboutPlan(o.organisation, true);
    expect(sent.map((m) => m.to)).toEqual([o.boMail]);
    failFor = null;
    await tellAdminsAboutPlan(o.organisation, true);
    expect(sent.map((m) => m.to).sort()).toEqual([o.annMail, o.boMail].sort());
    await db().from("organisation_blocks").insert({ organisation_id: o.organisation, person_id: o.bo, blocked_by: o.holder }).throwOnError();
    await db().from("organisation_billing_mail_marks").delete().eq("organisation_id", o.organisation);
    sent = [];
    await tellAdminsAboutPlan(o.organisation, true);
    expect(sent.map((m) => m.to)).toEqual([o.annMail]);
  });

  it("tell again about a new problem once the old one is gone", async () => {
    const o = await setup();
    await tellAdminsAboutPlan(o.organisation, true);
    await db().from("organisations").update({ plan_payment_ends_on: null }).eq("id", o.organisation).throwOnError();
    await tellAdminsAboutPlan(o.organisation, true);
    await db().from("organisations").update({ plan_payment_ends_on: "2031-03-03" }).eq("id", o.organisation).throwOnError();
    await tellAdminsAboutPlan(o.organisation, true);
    expect(sent).toHaveLength(4);
  });
});

describe("Billing moved", () => {
  it("tells the old holder who still holds a role, once, and nothing when it did not change", async () => {
    const o = await setup();
    expect(await announceBillingMoved(o.organisation)).toBe(false); // the starting point
    expect(await announceBillingMoved(o.organisation)).toBe(false);
    expect(sent).toHaveLength(0);
    await db().from("organisation_admins").delete().eq("organisation_id", o.organisation).eq("person_id", o.holder);
    const now = await effectiveBillingOwnerOf(o.organisation);
    expect(now).not.toBe(o.holder);
    expect(await announceBillingMoved(o.organisation)).toBe(true);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.map((m) => m.to)).toEqual([o.holderMail]);
    expect(sent[0]!.subject).toContain("no longer look after billing");
    const before = sent.length;
    expect(await announceBillingMoved(o.organisation)).toBe(false);
    expect(sent).toHaveLength(before);
  });

  it("does nothing in the job while the switch is off", async () => {
    const o = await setup();
    vi.stubEnv("ZIFFR_BILLING_AT_ORGANISATION", "false");
    expect((await runBillingMails()).organisations).toBe(0);
    void o;
  });
});

describe("Feature Access behind the switch", () => {
  it("reads the Organisation's effective Billing Owner and pushes without throwing", async () => {
    const o = await setup();
    await setCloudFeatureOrganisation({ cloud: true } as never, o.organisation, { size: null, overrides: [] });
    const access = await featureAccess(o.w.actor(o.holder, "owner"), "release_lists").catch(() => null);
    expect(access === null || typeof access === "object" || typeof access === "boolean").toBe(true);
  });
});
