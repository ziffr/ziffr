// The mails about an Organisation's Plan and billing against the real database (spec 0114a, ticket #3032): who is told, and only once.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { effectiveBillingOwnerOf } from "./organisation-billing";
import { announceBillingMoved, runBillingMails, sendBillingMigrationMails, setBillingMailTransport, tellAdminsAboutPlan } from "./organisation-billing-mail";
import { assertFeature, FeatureUnavailable, setCloudFeatureAccount } from "./feature-access";
import { adminSetup } from "./test/organisation-admin-fixtures";
import { workspace } from "./test/db-fixtures";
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
  for (const c of cleanups.splice(0).reverse()) await c();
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
  const pays = (account: string, paid: boolean) => setCloudFeatureAccount({ cloud: true } as never, { account, size: null, overrides: [{ key: "release_lists", value: paid, reason: "Test", endsAt: null }] });
  const answer = (w: { actor: (id: string, role: "owner") => never }, who: string) => assertFeature(w.actor(who, "owner"), "release_lists").then(() => true, (e) => { if (e instanceof FeatureUnavailable) return false; throw e; });

  /** An Organisation with no Plan pushed for it (so the Billing Owner's account decides), its first Admin H, and Workspace W whose own Billing Owner is X. */
  async function fixture() {
    const s = await adminSetup(); cleanups.push(s.cleanup);
    await db().from("feature_access_organisations").delete().eq("organisation_id", s.organisation).throwOnError();
    await db().from("feature_access_organisation_overrides").delete().eq("organisation_id", s.organisation).throwOnError();
    const x = await s.w.person("owner");
    await db().from("workspace_billing").update({ billing_owner_id: x }).eq("workspace_id", s.w.id).throwOnError();
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.owner);
    return { ...s, h: s.owner, x };
  }

  it("with the switch on, a Workspace gets the answer of the Organisation's Billing Owner, not its own", async () => {
    const f = await fixture();
    await pays(f.x, true); await pays(f.h, false);
    expect(await answer(f.w as never, f.x)).toBe(false);
    await pays(f.x, false); await pays(f.h, true);
    expect(await answer(f.w as never, f.x)).toBe(true);
  });

  it("with the switch off, the Workspace's own Billing Owner answers", async () => {
    const f = await fixture();
    vi.stubEnv("ZIFFR_BILLING_AT_ORGANISATION", "false");
    await pays(f.x, true); await pays(f.h, false);
    expect(await answer(f.w as never, f.x)).toBe(true);
    await pays(f.x, false); await pays(f.h, true);
    expect(await answer(f.w as never, f.x)).toBe(false);
  });

  it("keeps a Practice Workspace on its own Billing Owner", async () => {
    const f = await fixture();
    const p = await workspace("Practice", { practice: true, organisation: f.organisation }); cleanups.push(p.cleanup);
    const row = await db().from("workspaces").select("practice_for").eq("id", p.id).single();
    const mine = await p.person("owner", { id: row.data!.practice_for as string });
    await pays(mine, true); await pays(f.h, false);
    expect(await answer(p as never, mine)).toBe(true);
    await pays(mine, false); await pays(f.h, true);
    expect(await answer(p as never, mine)).toBe(false);
  });

  it("follows the next Admin when the Billing Owner is blocked, and falls back to the Workspace's own when no Admin is left", async () => {
    const f = await fixture();
    const ann = await f.w.person("admin");
    await db().from("organisation_admins").insert({ organisation_id: f.organisation, person_id: ann }).throwOnError();
    await pays(f.h, true); await pays(ann, false); await pays(f.x, false);
    expect(await answer(f.w as never, f.x)).toBe(true);
    await db().from("organisation_blocks").insert({ organisation_id: f.organisation, person_id: f.h, blocked_by: f.h }).throwOnError();
    expect(await effectiveBillingOwnerOf(f.organisation)).toBe(ann);
    expect(await answer(f.w as never, f.x)).toBe(false);
    await pays(ann, true);
    expect(await answer(f.w as never, f.x)).toBe(true);
    await db().from("organisation_admins").delete().eq("organisation_id", f.organisation).eq("person_id", ann).throwOnError();
    expect(await effectiveBillingOwnerOf(f.organisation)).toBeNull();
    await pays(f.x, false);
    expect(await answer(f.w as never, f.x)).toBe(false);
    await pays(f.x, true);
    expect(await answer(f.w as never, f.x)).toBe(true);
  });
});

describe("The one-time migration mails", () => {
  /** An Organisation of Workspace W (Owner H, the Billing Owner) and a second Workspace whose Owner has an address and held billing there. */
  async function twoHolders() {
    const s = await adminSetup(); cleanups.push(s.cleanup);
    const stamp = Date.now();
    await db().from("profiles").update({ email: `h-${stamp}@org.test` }).eq("id", s.owner).throwOnError();
    const w2 = await workspace("Second", { organisation: s.organisation }); cleanups.push(w2.cleanup);
    const other = await w2.person("owner", { email: `other-${stamp}@org.test` });
    return { ...s, w2, other, otherMail: `other-${stamp}@org.test` };
  }

  it("tell the former holder once, and nothing when a Workspace owner is added later", async () => {
    const o = await twoHolders();
    expect(await sendBillingMigrationMails(o.organisation)).toBe(1);
    expect(sent.map((m) => m.to)).toEqual([o.otherMail]);
    expect(await sendBillingMigrationMails(o.organisation)).toBe(0);
    const w3 = await workspace("Third", { organisation: o.organisation }); cleanups.push(w3.cleanup);
    await w3.person("owner", { email: `third-${Date.now()}@org.test` });
    expect(await sendBillingMigrationMails(o.organisation)).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it("tell nobody where one person held billing, and later holders never start it", async () => {
    const s = await adminSetup(); cleanups.push(s.cleanup);
    expect(await sendBillingMigrationMails(s.organisation)).toBe(0);
    const w2 = await workspace("Later", { organisation: s.organisation }); cleanups.push(w2.cleanup);
    await w2.person("owner", { email: `later-${Date.now()}@org.test` });
    expect(await sendBillingMigrationMails(s.organisation)).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("do not count a Practice Workspace", async () => {
    const s = await adminSetup(); cleanups.push(s.cleanup);
    const p = await workspace("Practice", { practice: true, organisation: s.organisation }); cleanups.push(p.cleanup);
    const row = await db().from("workspaces").select("practice_for").eq("id", p.id).single();
    await p.person("owner", { id: row.data!.practice_for as string, email: `practice-${Date.now()}@org.test` });
    expect(await sendBillingMigrationMails(s.organisation)).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("are tried again after a failed send, and not marked done meanwhile", async () => {
    const o = await twoHolders();
    failFor = o.otherMail;
    expect(await sendBillingMigrationMails(o.organisation)).toBe(0);
    failFor = null;
    expect(await sendBillingMigrationMails(o.organisation)).toBe(1);
  });
});

describe("Billing moved: repeated and failed", () => {
  it("tells again when billing moves A to B to A to B, and retries a failed send", async () => {
    const s = await adminSetup(); cleanups.push(s.cleanup);
    const stamp = Date.now();
    const a = s.owner;
    await db().from("profiles").update({ email: `a-${stamp}@org.test` }).eq("id", a).throwOnError();
    const b = await s.w.person("admin", { email: `b-${stamp}@org.test` });
    await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: b }).throwOnError();
    const set = (id: string) => db().from("organisation_billing").upsert({ organisation_id: s.organisation, billing_owner_id: id }, { onConflict: "organisation_id" }).throwOnError();
    await set(a);
    expect(await announceBillingMoved(s.organisation)).toBe(false); // starting point A
    const hops = [b, a, b];
    for (const to of hops) {
      await set(to);
      expect(await announceBillingMoved(s.organisation)).toBe(true);
    }
    expect(sent).toHaveLength(3);
    // A failed send moves nothing on: the next run tries again and tells once.
    await set(a);
    failFor = `b-${stamp}@org.test`;
    expect(await announceBillingMoved(s.organisation)).toBe(false);
    failFor = null;
    sent = [];
    expect(await announceBillingMoved(s.organisation)).toBe(true);
    expect(sent.map((m) => m.to)).toEqual([`b-${stamp}@org.test`]);
    expect(await announceBillingMoved(s.organisation)).toBe(false);
  });
});
