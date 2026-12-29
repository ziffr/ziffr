// A Showcase Partner's one-time sign-in against the real database (spec 0101 ticket 13, decision 35; GLOSSARY: Showcase Partner,
// Showcase Builder): a link made with a Builder's key opens a session for that person and Partner once; a used, expired, another
// person's, a suspended Partner's, a removed person's and a made-up person's link opens nothing; the session ends with the role.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import { workspace, SIGNED_IN } from "./test/db-fixtures";
import { makeShowcaseKey, revokeShowcaseKey, showcaseKeyActor, type ShowcaseKeyAuth } from "./showcase-keys";
import { enterPartnerScreen, issuePartnerSignIn, leavePartnerScreen, makeOwnPartnerSignIn, partnerSessionActor, partnerSessionOf } from "./showcase-partner-signin";
import { addPartnerPerson, createPartner, removePartnerPerson, suspendPartner, type ShowcaseServiceActor } from "./showcase-service";

const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const setting = async (name: string, value: string | null) => {
  if (value === null) await db().from("installation_settings").delete().eq("name", name);
  else await must(db().from("installation_settings").upsert({ name, value }));
};
const person = async (name: string, extra: Record<string, unknown> = {}) => { const id = `t-${randomUUID()}`; await must(db().from("profiles").insert({ id, name, role: "", color: "#000", ...extra })); return id; };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const tag = randomUUID().replace(/-/g, "").slice(0, 6);
const saved: Record<string, string | null> = {};
const made: string[] = [];
let staff: { personId: string };
let ann: string, ben: string, cy: string, dee: string;
let A: { id: string }, B: { id: string };
const as = (personId: string, partnerId: string | null): ShowcaseServiceActor => ({ personId, partnerId });
/** A key's actor with the scopes and limit given, as `showcaseKeyActor` builds it. */
const keyed = (personId: string, partnerId: string, scopes: ShowcaseKeyAuth["scopes"], onlyShowcase: string | null = null, keyId: string = randomUUID()) =>
  showcaseKeyActor({ keyId, prefix: "p", kind: "standard", partnerId, partnerSlug: "x", personId, scopes, onlyShowcase });
const ALL = ["showcase:read", "showcase:build", "showcase:words"] as const;

beforeAll(async () => {
  for (const n of ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS"]) saved[n] = ((await db().from("installation_settings").select("value").eq("name", n).maybeSingle()).data?.value as string | undefined) ?? null;
  await setting("ZIFFR_SHOWCASES", "true");
  await setting("ZIFFR_SHOWCASE_PARTNERS", "true");
  staff = { personId: await person("Staff admin"), ...SIGNED_IN };
  await must(db().from("installation_admins").insert({ person_id: staff.personId }));
  [ann, ben, cy, dee] = await Promise.all(["Ann", "Ben", "Cy", "Dee"].map((n) => person(n)));
  made.push(staff.personId, ann, ben, cy, dee);
  A = await createPartner(staff, { slug: `a${tag}`, name: "Firm A", adminPersonId: ann });
  B = await createPartner(staff, { slug: `b${tag}`, name: "Firm B", adminPersonId: cy });
  await addPartnerPerson(as(ann, A.id), ben, "builder");
});
afterAll(async () => {
  await db().from("showcase_partner_links").delete().in("person_id", made);
  await db().from("showcase_partner_sessions").delete().in("person_id", made);
  await db().from("showcase_keys").delete().in("person_id", made);
  await db().from("showcase_partners").delete().like("slug", `%${tag}`);
  await db().from("installation_admins").delete().eq("person_id", staff.personId);
  await db().from("profiles").delete().in("id", made);
  for (const [n, v] of Object.entries(saved)) await setting(n, v);
});

const link = async (who: string, partner: string) => (await issuePartnerSignIn({ partnerId: partner, personId: who, madeBy: who })).token;

describe("a Partner's one-time sign-in", () => {
  it("opens a session for that person and Partner, once, and keeps only hashes", async () => {
    const token = await link(ben, A.id);
    expect(await db().from("showcase_partner_links").select("id").eq("token_hash", sha(token)).maybeSingle().then((r) => Boolean(r.data))).toBe(true);
    expect((await db().from("showcase_partner_links").select("token_hash").eq("person_id", ben)).data?.every((r) => r.token_hash !== token)).toBe(true);
    const entry = await enterPartnerScreen(token);
    expect(entry).toMatchObject({ personId: ben, partnerId: A.id });
    expect(await db().from("showcase_partner_sessions").select("id").eq("secret_hash", sha(entry!.secret)).maybeSingle().then((r) => Boolean(r.data))).toBe(true);
    expect(await partnerSessionOf(entry!.secret)).toMatchObject({ personId: ben, partnerId: A.id });
    expect(await enterPartnerScreen(token)).toBeNull();
    await leavePartnerScreen(entry!.secret);
    expect(await partnerSessionOf(entry!.secret)).toBeNull();
  });

  it("turns away an expired link, a wrong shape and a secret that was never made", async () => {
    const token = await link(ben, A.id);
    await must(db().from("showcase_partner_links").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("token_hash", sha(token)));
    expect(await enterPartnerScreen(token)).toBeNull();
    expect(await enterPartnerScreen("short")).toBeNull();
    expect(await enterPartnerScreen("A".repeat(43))).toBeNull();
    expect(await partnerSessionOf("A".repeat(43))).toBeNull();
  });

  it("gives a link to nobody but a person who holds a role in an active Partner, and never in another's name", async () => {
    await expect(issuePartnerSignIn({ partnerId: A.id, personId: dee, madeBy: dee })).rejects.toThrow();
    await expect(issuePartnerSignIn({ partnerId: A.id, personId: cy, madeBy: cy })).rejects.toThrow();
    const token = await link(ben, A.id);
    const entry = await enterPartnerScreen(token);
    expect(entry!.personId).toBe(ben);
    expect(entry!.personId).not.toBe(ann);
    await leavePartnerScreen(entry!.secret);
  });

  it("refuses a made-up person and an erased one, though they hold a role row", async () => {
    const practice = await workspace("Practice", { practice: true });
    try {
    const maker = await practice.madeUp("member");
    const gone = await person("Erased", { erased_at: new Date().toISOString() });
    made.push(maker, gone);
    await must(db().from("showcase_partner_people").insert([{ partner_id: A.id, person_id: maker, role: "builder" }, { partner_id: A.id, person_id: gone, role: "builder" }]));
    await expect(issuePartnerSignIn({ partnerId: A.id, personId: maker, madeBy: ann })).rejects.toThrow();
    await expect(issuePartnerSignIn({ partnerId: A.id, personId: gone, madeBy: ann })).rejects.toThrow();
    } finally { await db().from("showcase_partner_people").delete().eq("partner_id", A.id).neq("person_id", ann).neq("person_id", ben); await practice.cleanup(); }
  });

  it("ends with a suspended Partner and with a removed role, even for a link or session already made", async () => {
    const waiting = await link(ben, A.id);
    const live = (await enterPartnerScreen(await link(ben, A.id)))!;
    await suspendPartner(staff, A.id, true);
    expect(await partnerSessionOf(live.secret)).toBeNull();
    expect(await enterPartnerScreen(waiting)).toBeNull();
    await expect(issuePartnerSignIn({ partnerId: A.id, personId: ben, madeBy: ben })).rejects.toThrow();
    await suspendPartner(staff, A.id, false);
    const again = (await enterPartnerScreen(await link(ben, A.id)))!;
    await removePartnerPerson(as(ann, A.id), ben, "builder");
    expect(await partnerSessionOf(again.secret)).toBeNull();
    await addPartnerPerson(as(ann, A.id), ben, "builder");
  });

  it("limits waiting links to five a person", async () => {
    for (let i = 0; i < 5; i++) await link(cy, B.id);
    await expect(issuePartnerSignIn({ partnerId: B.id, personId: cy, madeBy: cy })).rejects.toThrow(/Too many/);
  });

  /** A real full key of the person, as its actor. */
  const fullKey = async (who: string, partner: string) => {
    const k = await makeShowcaseKey(as(who, partner), { name: "login", scopes: [...ALL] });
    return { id: k.id, actor: keyed(who, partner, [...ALL], null, k.id) };
  };

  it("makes the key's own person's link only for a key with every scope and no one-Showcase limit", async () => {
    const { actor } = await fullKey(ben, A.id);
    const ok = await makeOwnPartnerSignIn(actor);
    expect((await enterPartnerScreen(ok.token))?.personId).toBe(ben);
    await expect(makeOwnPartnerSignIn(keyed(ben, A.id, ["showcase:read"]))).rejects.toThrow(/every scope/);
    await expect(makeOwnPartnerSignIn(keyed(ben, A.id, [...ALL], "some-showcase"))).rejects.toThrow(/every scope/);
    await expect(makeOwnPartnerSignIn(keyed(dee, A.id, [...ALL]))).rejects.toThrow();
    await expect(makeOwnPartnerSignIn(as(ben, A.id))).rejects.toThrow(/Only a Showcase Key/);
    // A key that does not exist (or is not this person's) makes no link.
    await expect(makeOwnPartnerSignIn(keyed(ben, A.id, [...ALL], null, randomUUID()))).rejects.toThrow();
  });

  it("gives the session no more than the key: it makes no key, revokes no key, manages no person", async () => {
    const { id, actor } = await fullKey(ann, A.id);
    const entry = (await enterPartnerScreen((await makeOwnPartnerSignIn(actor)).token))!;
    const session = partnerSessionActor((await partnerSessionOf(entry.secret))!);
    expect(session.viaKey).toBeTruthy();
    await expect(makeOwnPartnerSignIn(session)).rejects.toThrow(/Only a Showcase Key/);
    await expect(makeOwnPartnerSignIn({ ...keyed(ann, A.id, [...ALL]), viaKey: { scopes: [...ALL], onlyShowcase: null } })).rejects.toThrow(/Only a Showcase Key/);
    await expect(makeShowcaseKey(session, { name: "more" })).rejects.toThrow(/makes no key/);
    await expect(revokeShowcaseKey(session, id)).rejects.toThrow(/revokes no key/);
    await expect(addPartnerPerson(session, dee, "builder")).rejects.toThrow();
    await expect(removePartnerPerson(session, ben, "builder")).rejects.toThrow();
  });

  it("ends when the key behind the link is revoked, and a link of a revoked or expired key opens nothing", async () => {
    const { id, actor } = await fullKey(ben, A.id);
    const waiting = (await makeOwnPartnerSignIn(actor)).token;
    const live = (await enterPartnerScreen((await makeOwnPartnerSignIn(actor)).token))!;
    expect(await partnerSessionOf(live.secret)).not.toBeNull();
    await revokeShowcaseKey(as(ann, A.id), id);
    expect(await partnerSessionOf(live.secret)).toBeNull();
    expect(await enterPartnerScreen(waiting)).toBeNull();
    await expect(makeOwnPartnerSignIn(actor)).rejects.toThrow();
    const second = await fullKey(ben, A.id);
    const t2 = (await makeOwnPartnerSignIn(second.actor)).token;
    const s2 = (await enterPartnerScreen((await makeOwnPartnerSignIn(second.actor)).token))!;
    await must(db().from("showcase_keys").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", second.id));
    expect(await partnerSessionOf(s2.secret)).toBeNull();
    expect(await enterPartnerScreen(t2)).toBeNull();
  });

  it("ends for a blocked person", async () => {
    const { data: au, error } = await db().auth.admin.createUser({ email: `fakekey-${tag}@example.invalid`, email_confirm: true });
    if (error || !au.user) throw new Error(error?.message ?? "no user");
    try {
      const who = await person("Blocked", { auth_user_id: au.user.id });
      made.push(who);
      await addPartnerPerson(as(ann, A.id), who, "builder");
      const entry = (await enterPartnerScreen(await link(who, A.id)))!;
      expect(await partnerSessionOf(entry.secret)).not.toBeNull();
      await db().auth.admin.updateUserById(au.user.id, { ban_duration: "24h" });
      expect(await partnerSessionOf(entry.secret)).toBeNull();
      await expect(issuePartnerSignIn({ partnerId: A.id, personId: who, madeBy: ann })).rejects.toThrow();
    } finally {
      await db().auth.admin.deleteUser(au.user.id);
    }
  });

  it("leaves no link or session behind when the Partner goes (cascade)", async () => {
    const P = await createPartner(staff, { slug: `c${tag}`, name: "Firm C", adminPersonId: dee });
    const token = await link(dee, P.id);
    const entry = (await enterPartnerScreen(await link(dee, P.id)))!;
    expect(token).toBeTruthy();
    await must(db().from("showcase_partners").delete().eq("id", P.id));
    expect(await partnerSessionOf(entry.secret)).toBeNull();
    for (const t of ["showcase_partner_links", "showcase_partner_sessions"]) expect((await db().from(t).select("id").eq("partner_id", P.id)).data, t).toEqual([]);
  });

  it("erasing a person works and takes their links and sessions, and links they or their key made", async () => {
    const maker = await person("Maker");
    const target = await person("Target");
    made.push(maker, target);
    await addPartnerPerson(as(ann, A.id), maker, "builder");
    await addPartnerPerson(as(ann, A.id), target, "builder");
    const forTarget = (await issuePartnerSignIn({ partnerId: A.id, personId: target, madeBy: maker })).token;
    const entry = (await enterPartnerScreen(await link(maker, A.id)))!;
    const key = await makeShowcaseKey(as(maker, A.id), { name: "erase", scopes: [...ALL] });
    await makeOwnPartnerSignIn(keyed(maker, A.id, [...ALL], null, key.id));
    await expect(erasePerson({ personId: maker })).resolves.toBeDefined();
    expect(await partnerSessionOf(entry.secret)).toBeNull();
    expect(await enterPartnerScreen(forTarget)).toBeNull();
    for (const t of ["showcase_partner_links", "showcase_partner_sessions"]) expect((await db().from(t).select("id").eq("person_id", maker)).data, t).toEqual([]);
    expect((await db().from("showcase_partner_links").select("id").eq("made_by", maker)).data).toEqual([]);
    await expect(erasePerson({ personId: target })).resolves.toBeDefined();
  });

  it("does nothing while Showcases are off", async () => {
    const token = await link(ben, A.id);
    await setting("ZIFFR_SHOWCASES", "false");
    expect(await enterPartnerScreen(token)).toBeNull();
    await expect(issuePartnerSignIn({ partnerId: A.id, personId: ben, madeBy: ben })).rejects.toThrow();
    await setting("ZIFFR_SHOWCASES", "true");
  });
});
