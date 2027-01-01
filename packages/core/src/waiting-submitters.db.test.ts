// Waiting Submitters against the real database (spec 0040; ADR 0015): before the Owner's first value only colleagues at
// the company domain of the Owner's proven address are invited and asked; everyone else gets nothing by any path, and is
// invited once, when the trial opens.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { acceptInvitation, inviteByEmail, isPublicDomain, PUBLIC_DOMAINS } from "./invitations";
import { mailboxKey, sendDelivery, type MailTransport } from "./mail";
import { forgetStoredSettings } from "./settings-in-effect";
import { resetTrialLimits, workspace } from "./test/db-fixtures";
import { trialHoldsBack, TRIAL_HOLDS_BACK } from "./trials";
import { addPeopleAsSubmitters, createWithPeople, peopleOutlook, releaseWaiting, waitingSubmitters } from "./waiting-submitters";
import { onValue } from "./workflow-engine";

const SETTINGS = { ZIFFR_SECRETS_KEY: Buffer.alloc(32, 5).toString("base64"), ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
const sent: string[] = [];
const transport: MailTransport = async (m) => { sent.push(String(m.to)); return { messageId: "test" }; };
const cleanups: (() => Promise<void>)[] = [];
beforeAll(async () => {
  for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; }
  saved.ZIFFR_CLOUD_KEY = process.env.ZIFFR_CLOUD_KEY;
  process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
  await resetTrialLimits();
});
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  await resetTrialLimits();
  forgetStoredSettings();
});
beforeEach(async () => { sent.length = 0; await resetTrialLimits(); forgetStoredSettings(); });
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const tag = () => randomUUID().slice(0, 8);

/** A trial whose Owner signed in with an address at `domain` (null: never proved one), with one Metric and no value. */
async function trial(domain: string | null = `co-${tag()}.test`) {
  const w = await workspace("Trial");
  cleanups.push(async () => { await db().from("invitation_emails").delete().eq("workspace_id", w.id); await w.cleanup(); });
  await w.trial(day(7));
  const owner = await w.person("owner");
  if (domain) {
    const { data, error } = await db().auth.admin.createUser({ email: `o-${tag()}@${domain}`, email_confirm: true });
    if (error || !data.user) throw new Error("Test setup: the sign-in was not made.");
    const user = data.user.id;
    cleanups.unshift(async () => { await db().auth.admin.deleteUser(user); });
    const set = await db().from("profiles").update({ auth_user_id: user }).eq("id", owner);
    if (set.error) throw new Error(set.error.message);
  }
  const metric = await w.metric(owner);
  return { ...w, domain: domain ?? "", owner, actor: w.actor(owner), metric, actorOf: w.actor, newMetric: w.metric };
}
type Trial = Awaited<ReturnType<typeof trial>>;

const add = (t: Trial, email: string, name = "Colleague") => addPeopleAsSubmitters(t.actor, t.metric.id, [{ name, email }], undefined, transport);
const deliveries = async (personId: string) => (await db().from("deliveries").select("mail_state").eq("recipient_id", personId)).data ?? [];
const invitations = async (t: Trial) => (await db().from("invitations").select("email").eq("workspace_id", t.id)).data ?? [];
/** The Owner records a first value, and whoever waits is released with the test's mail. */
async function open(t: Trial) {
  const { error } = await db().from("observations").insert({ metric_id: t.metric.id, period_start: "2026-11-01", value: 3, submitter_id: t.owner, source: "web_form", workspace_id: t.id });
  if (error) throw new Error(error.message);
  await releaseWaiting(t.id, transport);
}

describe("a colleague at the Owner's company domain", () => {
  it("is invited and asked at once, before the Owner has a value", async () => {
    const t = await trial();
    const email = `anna@${t.domain}`;
    const [r] = await add(t, email.toUpperCase());
    expect(r.outcome).toBe("invited_and_asked");
    expect(await invitations(t)).toEqual([{ email }]);
    expect((await deliveries(r.personId)).map((d) => d.mail_state)).toEqual(["queued"]);
    // The check right before sending agrees: it leaves.
    const { data } = await db().from("deliveries").select("id").eq("recipient_id", r.personId).single();
    sent.length = 0;
    expect(await sendDelivery(data!.id, transport)).toBe("sent");
    expect(sent).toEqual([email]);
    expect(await waitingSubmitters(t.actor, t.metric.id)).toEqual([]);
    // Only the request for a value: nothing else reaches them.
    expect(await trialHoldsBack(t.id, r.personId)).toBe(TRIAL_HOLDS_BACK.contact);
    expect(await trialHoldsBack(t.id, r.personId, { asking: true })).toBeNull();
  });
});

describe("a colleague whose invitation did not go out", () => {
  const notAsked = async (t: Trial, personId: string) => {
    expect((await deliveries(personId)).filter((d) => d.mail_state !== "outbox")).toEqual([]);
    expect(await trialHoldsBack(t.id, personId, { asking: true })).toBe(TRIAL_HOLDS_BACK.contact);
    expect(await waitingSubmitters(t.actor, t.metric.id)).toMatchObject([{ personId, state: "invited" }]);
  };
  const stopAddress = async (email: string) => {
    const key = mailboxKey(email);
    cleanups.unshift(async () => { await db().from("invitation_stops").delete().eq("address_key", key); });
    const { error } = await db().from("invitation_stops").insert({ address_key: key });
    if (error) throw new Error(error.message);
  };

  it("is not asked at a stopped address", async () => {
    const t = await trial();
    const email = `stop-${tag()}@${t.domain}`;
    await stopAddress(email);
    const [r] = await add(t, email);
    expect(r.outcome).toBe("invited");
    await notAsked(t, r.personId);
    expect(sent).toEqual([]);
  });

  it("is not asked when the invitation could not be sent, by either path", async () => {
    const t = await trial();
    const failing: MailTransport = async () => { throw new Error("down"); };
    const [r] = await addPeopleAsSubmitters(t.actor, t.metric.id, [{ name: "Colleague", email: `f-${tag()}@${t.domain}` }], undefined, failing);
    expect(r.outcome).toBe("invited");
    await releaseWaiting(t.id, failing);
    await notAsked(t, r.personId);
  });

  it("is held back when the address is stopped after the invitation", async () => {
    const t = await trial();
    const email = `late-${tag()}@${t.domain}`;
    const [r] = await add(t, email);
    await stopAddress(email);
    expect(await trialHoldsBack(t.id, r.personId, { asking: true })).toBe(TRIAL_HOLDS_BACK.contact);
  });
});

describe("any other address", () => {
  const others: [string, () => Promise<{ t: Trial; email: string }>][] = [
    ["free mail, also for an Owner there", async () => { const t = await trial("gmail.com"); return { t, email: `x-${tag()}@gmail.com` }; }],
    ["a lookalike domain", async () => { const t = await trial(); return { t, email: `x@${t.domain.replace("co-", "c0-")}` }; }],
    ["a subdomain", async () => { const t = await trial(); return { t, email: `x@mail.${t.domain}` }; }],
    ["a longer domain ending alike", async () => { const t = await trial(); return { t, email: `x@not${t.domain}` }; }],
    ["an Owner who proved no address", async () => { const t = await trial(null); return { t, email: "x@unproven.test" }; }],
  ];
  it.each(others)("%s waits and gets nothing", async (_, make) => {
    const { t, email } = await make();
    const [r] = await add(t, email);
    expect(r.outcome).toBe("waiting");
    await releaseWaiting(t.id, transport);
    await deliverPrompt({ metricId: t.metric.id, submitterId: r.personId });
    expect(await invitations(t)).toEqual([]);
    expect((await deliveries(r.personId)).filter((d) => d.mail_state !== "outbox")).toEqual([]);
    expect(await trialHoldsBack(t.id, r.personId, { asking: true })).toBe(TRIAL_HOLDS_BACK.contact);
    expect(sent).toEqual([]);
    await expect(inviteByEmail(t.actor, { email, role: "member" }, transport)).rejects.toThrow(/first value/);
    expect(await waitingSubmitters(t.actor, t.metric.id)).toEqual([{ personId: r.personId, name: "Colleague", state: "waiting" }]);
  });

  it("is invited once when the Owner's first value opens the trial, and asked once on joining", async () => {
    const t = await trial();
    const email = `partner-${tag()}@elsewhere.test`;
    const [r] = await add(t, email);
    await open(t);
    await releaseWaiting(t.id, transport);
    await onValue(t.metric.id, "2026-11-01", t.owner);
    expect(await invitations(t)).toEqual([{ email }]);
    expect(sent).toEqual([email]);
    expect((await deliveries(r.personId)).filter((d) => d.mail_state !== "outbox")).toEqual([]);
    expect(await waitingSubmitters(t.actor, t.metric.id)).toMatchObject([{ state: "invited" }]);

    const joiner = `t-${randomUUID()}`;
    cleanups.unshift(async () => { await db().from("profiles").delete().eq("id", joiner); });
    await db().from("profiles").insert({ id: joiner, name: "Joiner", role: "", color: "#000", email });
    const { data } = await db().from("invitations").select("token_hash").eq("workspace_id", t.id).single();
    // The link's own token is only in the mail; the test sets one it knows.
    const { hashToken } = await import("./link-token");
    await db().from("invitations").update({ token_hash: hashToken("k".repeat(43)) }).eq("token_hash", data!.token_hash);
    await acceptInvitation({ personId: joiner, verifiedEmail: email }, "k".repeat(43));
    expect(await deliveries(joiner)).toHaveLength(1);
    expect(await waitingSubmitters(t.actor, t.metric.id)).toEqual([]);
  });

  it("gets no invitation when no longer a Submitter", async () => {
    const t = await trial();
    const [r] = await add(t, `gone-${tag()}@elsewhere.test`);
    await db().from("tokens").delete().eq("metric_id", t.metric.id).eq("submitter_id", r.personId);
    await open(t);
    expect(await invitations(t)).toEqual([]);
  });
});

describe("who may", () => {
  it("shows who waits only to those who manage the Metric", async () => {
    const t = await trial();
    await add(t, `w-${tag()}@elsewhere.test`);
    const other = await t.person("member");
    await expect(waitingSubmitters(t.actorOf(other, "member"), t.metric.id)).rejects.toThrow(Forbidden);
    await expect(addPeopleAsSubmitters(t.actorOf(other, "member"), t.metric.id, [{ personId: other }])).rejects.toThrow(Forbidden);
  });

  it("asks a member at once, and refuses more people than the trial holds before making any", async () => {
    const t = await trial();
    const member = await t.person("member");
    expect(await addPeopleAsSubmitters(t.actor, t.metric.id, [{ personId: member }])).toMatchObject([{ outcome: "asked" }]);
    const many = Array.from({ length: 6 }, (_, i) => ({ name: `P ${i}`, email: `p${i}-${tag()}@elsewhere.test` }));
    await expect(addPeopleAsSubmitters(t.actor, t.metric.id, many)).rejects.toThrow(/at most/);
    expect((await db().from("contacts").select("person_id").eq("workspace_id", t.id)).data).toEqual([]);
  });

  it("does not tell an Editor who may not add people whether an address is known", async () => {
    const t = await trial();
    const member = await t.person("member");
    const metric = await t.newMetric(member);
    const known = `known-${tag()}@elsewhere.test`;
    await add(t, known);
    for (const email of [known, `new-${tag()}@elsewhere.test`]) {
      for (const entry of [{ name: "X", email }, { personId: "x".repeat(65), name: "X", email }]) {
        await expect(addPeopleAsSubmitters(t.actorOf(member, "member"), metric.id, [entry])).rejects.toThrow(Forbidden);
      }
    }
  });

  it("knows the same free-mail domains in the database as in the core", async () => {
    const samples = ["hotmail.fr", "live.co.uk", "outlook.com.au", "yahoo.co.jp", "gmx.fr", "comcast.net", "btinternet.com", "live.acme.com", "hotmail-gmbh.de", "acme.com", "outlook.company"];
    for (const d of samples) expect(await db().rpc("is_public_mail_domain", { p: d }), d).toMatchObject({ data: isPublicDomain(d) });
    expect(samples.filter(isPublicDomain)).toEqual(samples.slice(0, 7));
  });

  it("keeps the database's free-mail list equal to the core's", async () => {
    const { data } = await db().rpc("public_mail_domains");
    expect([...(data as string[])].sort()).toEqual([...PUBLIC_DOMAINS].sort());
  });
});

describe("New metric with people", () => {
  it("says what would happen to each Contact, and makes the Metric with those who wait not asked", async () => {
    const t = await trial();
    const first = await add(t, `a-${tag()}@other.test`, "Outsider");
    const outlook = await peopleOutlook(t.actor);
    expect(outlook.trial).toEqual({ open: false, companyDomain: t.domain });
    expect(outlook.contacts[first[0].personId]).toBe("waiting");
    let given: string[] = [];
    const made = await createWithPeople(t.actor, [t.owner, first[0].personId], [{ name: "Anna", email: `anna@${t.domain}` }], async (ids) => { given = ids; return { id: t.metric.id }; }, undefined, transport);
    expect(given).toEqual([t.owner]);
    expect(made.peopleLeftOut).toBeUndefined();
    expect((await waitingSubmitters(t.actor, t.metric.id)).map((w) => w.state)).toEqual(["waiting"]);
    expect((await invitations(t)).map((i) => i.email)).toEqual([`anna@${t.domain}`]);
  });

  it("refuses a Member a new name and address, before anything is made", async () => {
    const t = await trial();
    const member = t.actorOf(await t.person("member"), "member");
    let made = false;
    await expect(createWithPeople(member, [], [{ name: "Anna", email: "anna@other.test" }], async () => { made = true; return { id: t.metric.id }; })).rejects.toThrow(Forbidden);
    expect(made).toBe(false);
    expect((await peopleOutlook(member)).trial?.companyDomain).toBeNull();
  });
});
