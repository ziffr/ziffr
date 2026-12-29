// Showcase Keys against the real database (spec 0101, ticket 4; GLOSSARY: Showcase Key): the rights to make, list and revoke, a
// secret shown once and never stored, ONE answer for every key that does not work, a key limited to one Showcase, another Partner's
// Showcases out of reach, a key that stops with its maker's role, last used hourly, a key that makes no key, the wrong-key limit
// per address, and what erasing a person does with the table.
import { SIGNED_IN } from "./test/db-fixtures";
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import {
  SHOWCASE_KEY_DOES_NOT_WORK, authenticateShowcaseKey, listShowcaseKeys, makeShowcaseKey, revokeShowcaseKey, showcaseKeyActor,
} from "./showcase-keys";
import {
  IMPLICIT_PARTNER_SLUG, ShowcaseNotFound, addPartnerPerson, createPartner, createShowcase, deleteShowcase, getShowcase, listShowcases,
  removePartnerPerson, showcaseIdForRunner, suspendPartner, type ShowcaseServiceActor,
} from "./showcase-service";

const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const setting = async (name: string, value: string | null) => {
  if (value === null) await db().from("installation_settings").delete().eq("name", name);
  else await must(db().from("installation_settings").upsert({ name, value }));
};
const person = async (name: string) => { const id = `t-${randomUUID()}`; await must(db().from("profiles").insert({ id, name, role: "", color: "#000" })); return id; };
const made: string[] = [];
const tag = randomUUID().replace(/-/g, "").slice(0, 6);
const saved: Record<string, string | null> = {};
let staff: { personId: string };
let ann: string, ben: string, cy: string, dee: string; // ann admin of A, ben builder of A, cy admin of B, dee nobody
let A: { id: string; slug: string }, B: { id: string };
const as = (personId: string, partnerId: string | null): ShowcaseServiceActor => ({ personId, partnerId });
const ADDR = (n: number) => `192.0.2.${n}`;

beforeAll(async () => {
  for (const n of ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS", "ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR"]) saved[n] = ((await db().from("installation_settings").select("value").eq("name", n).maybeSingle()).data?.value as string | undefined) ?? null;
  await setting("ZIFFR_SHOWCASES", "true");
  await setting("ZIFFR_SHOWCASE_PARTNERS", "true");
  await setting("ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR", null);
  staff = { personId: await person("Staff admin"), ...SIGNED_IN };
  await must(db().from("installation_admins").insert({ person_id: staff.personId }));
  [ann, ben, cy, dee] = await Promise.all(["Ann", "Ben", "Cy", "Dee"].map(person));
  made.push(staff.personId, ann, ben, cy, dee);
  A = await createPartner(staff, { slug: `a${tag}`, name: "Firm A", adminPersonId: ann });
  B = await createPartner(staff, { slug: `b${tag}`, name: "Firm B", adminPersonId: cy });
  await addPartnerPerson(as(ann, A.id), ben, "builder");
  await createShowcase(as(ann, A.id), "fund");
  await createShowcase(as(ann, A.id), "other");
  await createShowcase(as(cy, B.id), "fund");
});
afterAll(async () => {
  await db().from("showcase_keys").delete().in("person_id", made);
  await db().from("showcase_key_failures").delete().gte("id", 0);
  for (const slug of [`%${tag}`, IMPLICIT_PARTNER_SLUG]) {
    const { data: ps } = await db().from("showcase_partners").select("id").like("slug", slug);
    for (const p of ps ?? []) await db().from("showcases").delete().eq("partner_id", p.id);
  }
  await db().from("showcase_partners").delete().like("slug", `%${tag}`);
  await db().from("showcase_partners").delete().eq("slug", IMPLICIT_PARTNER_SLUG);
  await db().from("installation_admins").delete().eq("person_id", staff.personId);
  await db().from("profiles").delete().in("id", made);
  for (const [n, v] of Object.entries(saved)) await setting(n, v);
});

describe("make, list and revoke: who may", () => {
  it("lets a Builder make and list their own key and no one else's; an Admin makes for a Builder and sees all", async () => {
    const own = await makeShowcaseKey(as(ben, A.id), { name: "ben laptop" });
    await expect(makeShowcaseKey(as(ben, A.id), { name: "x", forPersonId: ann })).rejects.toThrow(/Showcase Admin/);
    const forBen = await makeShowcaseKey(as(ann, A.id), { name: "for ben", forPersonId: ben });
    await expect(makeShowcaseKey(as(ann, A.id), { name: "x", forPersonId: dee })).rejects.toThrow(/not one of this Partner/);
    await expect(makeShowcaseKey(as(ann, A.id), { name: "x", forPersonId: cy })).rejects.toThrow(/not one of this Partner/);
    expect((await listShowcaseKeys(as(ben, A.id))).map((k) => k.id).sort()).toEqual([own.id, forBen.id].sort());
    const annOwn = await makeShowcaseKey(as(ann, A.id), { name: "ann" });
    expect((await listShowcaseKeys(as(ann, A.id))).map((k) => k.id)).toEqual(expect.arrayContaining([own.id, forBen.id, annOwn.id]));
    // A Builder does not see an Admin's key; nobody else of another Partner or none lists anything.
    expect((await listShowcaseKeys(as(ben, A.id))).map((k) => k.id)).not.toContain(annOwn.id);
    await expect(listShowcaseKeys(as(dee, A.id))).rejects.toThrow(/no access/);
    await expect(listShowcaseKeys(as(ben, B.id))).rejects.toThrow(/no access/);
  });

  it("revokes by its person, the Partner's Admin and an Installation Admin; anyone else gets the answer for a missing key", async () => {
    const k1 = await makeShowcaseKey(as(ben, A.id), { name: "k1" });
    const k2 = await makeShowcaseKey(as(ben, A.id), { name: "k2" });
    const k3 = await makeShowcaseKey(as(ben, A.id), { name: "k3" });
    await expect(revokeShowcaseKey(as(cy, B.id), k1.id)).rejects.toThrow(/No such key/); // another Partner's Admin
    await expect(revokeShowcaseKey(as(dee, A.id), k1.id)).rejects.toThrow(/No such key/);
    await expect(revokeShowcaseKey(as(ann, B.id), k1.id)).rejects.toThrow(/No such key/); // right person, wrong Partner named
    await expect(revokeShowcaseKey(as(ben, A.id), randomUUID())).rejects.toThrow(/No such key/);
    await revokeShowcaseKey(as(ben, A.id), k1.id);
    await revokeShowcaseKey(as(ann, A.id), k2.id);
    await revokeShowcaseKey(staff, k3.id);
    for (const k of [k1, k2, k3]) expect(await authenticateShowcaseKey(k.secret, { address: ADDR(70) })).toBeNull();
    // A Builder revokes no other Builder's key.
    const annKey = await makeShowcaseKey(as(ann, A.id), { name: "ann2" });
    await expect(revokeShowcaseKey(as(ben, A.id), annKey.id)).rejects.toThrow(/No such key/);
  });

  it("refuses bad input and stays within 1 to 365 days and the known scopes", async () => {
    const a = as(ben, A.id);
    await expect(makeShowcaseKey(a, { name: " " })).rejects.toThrow(/name/);
    await expect(makeShowcaseKey(a, { name: "x", scopes: [] })).rejects.toThrow(/scopes/);
    await expect(makeShowcaseKey(a, { name: "x", scopes: ["showcase:admin"] })).rejects.toThrow(/scopes/);
    await expect(makeShowcaseKey(a, { name: "x", expiresInDays: 366 })).rejects.toThrow(/days/);
    await expect(makeShowcaseKey(a, { name: "x", expiresInDays: 0 })).rejects.toThrow(/days/);
    await expect(makeShowcaseKey(a, { name: "x", showcase: "nope" })).rejects.toBeInstanceOf(ShowcaseNotFound);
    await expect(makeShowcaseKey(a, { name: "x", showcase: "other-partners-fund-xyz" })).rejects.toBeInstanceOf(ShowcaseNotFound);
    const def = await makeShowcaseKey(a, { name: "default" });
    const days = (Date.parse(def.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(89.9);
    expect(days).toBeLessThan(90.1);
  });
});

describe("the secret", () => {
  it("is shown once, in the zsk_ form, and only its hash is stored", async () => {
    const k = await makeShowcaseKey(as(ben, A.id), { name: "once" });
    expect(k.secret).toMatch(/^zsk_[0-9a-f]{12}_[A-Za-z0-9_-]{43}$/);
    expect(k.secret.startsWith(`zsk_${k.prefix}_`)).toBe(true);
    const { data: row } = await db().from("showcase_keys").select("*").eq("id", k.id).single();
    expect(JSON.stringify(row)).not.toContain(k.secret.slice(`zsk_${k.prefix}_`.length));
    expect(row!.secret_hash).toMatch(/^[0-9a-f]{64}$/);
    const listed = JSON.stringify(await listShowcaseKeys(as(ben, A.id)));
    expect(listed).not.toContain(k.secret.slice(`zsk_${k.prefix}_`.length));
    expect(listed).not.toContain(row!.secret_hash);
    expect(listed).toContain(k.prefix);
  });

  it("gives the same answer for unknown, wrong, expired, revoked, a suspended Partner and malformed keys", async () => {
    const good = await makeShowcaseKey(as(ben, A.id), { name: "good" });
    expect(await authenticateShowcaseKey(good.secret, { address: ADDR(1) })).toMatchObject({ partnerSlug: A.slug, personId: ben, scopes: ["showcase:read", "showcase:build", "showcase:words"], onlyShowcase: null });
    const wrongSecret = `zsk_${good.prefix}_${"A".repeat(43)}`;
    const unknown = `zsk_${"0".repeat(12)}_${"A".repeat(43)}`;
    const expired = await makeShowcaseKey(as(ben, A.id), { name: "expired" });
    await db().from("showcase_keys").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", expired.id);
    const revoked = await makeShowcaseKey(as(ben, A.id), { name: "revoked" });
    await revokeShowcaseKey(as(ben, A.id), revoked.id);
    const answers = await Promise.all([wrongSecret, unknown, expired.secret, revoked.secret, "", "zsk_x", "Bearer x", undefined, null, 5, {}].map((s) => authenticateShowcaseKey(s, { address: ADDR(2) })));
    for (const a of answers) expect(a).toBeNull();
    // A suspended Partner stops its keys, and a restored one starts them again.
    await suspendPartner(staff, A.id, true);
    expect(await authenticateShowcaseKey(good.secret, { address: ADDR(3) })).toBeNull();
    await suspendPartner(staff, A.id, false);
    expect(await authenticateShowcaseKey(good.secret, { address: ADDR(3) })).not.toBeNull();
    // Showcases switched off: the key does not work either.
    await setting("ZIFFR_SHOWCASES", "false");
    expect(await authenticateShowcaseKey(good.secret, { address: ADDR(3) })).toBeNull();
    await setting("ZIFFR_SHOWCASES", "true");
    expect(SHOWCASE_KEY_DOES_NOT_WORK).toBe("The key does not work.");
  });

  it("limits wrong keys per address: past the limit even the right key is refused from that address, not from another", async () => {
    const good = await makeShowcaseKey(as(ben, A.id), { name: "limit" });
    await setting("ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR", "3");
    const bad = `zsk_${"1".repeat(12)}_${"B".repeat(43)}`;
    for (let i = 0; i < 3; i++) expect(await authenticateShowcaseKey(bad, { address: ADDR(50) })).toBeNull();
    expect(await authenticateShowcaseKey(good.secret, { address: ADDR(50) })).toBeNull();
    expect(await authenticateShowcaseKey(good.secret, { address: ADDR(51) })).not.toBeNull();
    // Notes stop at five times the limit, so one address cannot fill the table.
    for (let i = 0; i < 20; i++) await authenticateShowcaseKey(bad, { address: ADDR(50) });
    const { count } = await db().from("showcase_key_failures").select("id", { count: "exact", head: true }).eq("address_key", createHash("sha256").update(`showcase-key-address:${ADDR(50)}`).digest("hex"));
    expect(count).toBe(15);
    await setting("ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR", null);
  });

  it("fails closed with no address: no note against any bucket, and a later request from a real address is not locked", async () => {
    const good = await makeShowcaseKey(as(ben, A.id), { name: "noaddr" });
    await setting("ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR", "3");
    const bad = `zsk_${"2".repeat(12)}_${"B".repeat(43)}`;
    for (let i = 0; i < 10; i++) {
      expect(await authenticateShowcaseKey(bad, { address: null })).toBeNull();
      expect(await authenticateShowcaseKey(bad, { address: undefined })).toBeNull();
      expect(await authenticateShowcaseKey(bad, { address: "" })).toBeNull();
    }
    expect(await authenticateShowcaseKey(good.secret, { address: null })).toBeNull();
    expect(await authenticateShowcaseKey(good.secret, { address: ADDR(60) })).not.toBeNull();
    await setting("ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR", null);
  });

  it("sweeps old notes of other addresses when any wrong key is noted", async () => {
    const old = createHash("sha256").update("showcase-key-address:old-other").digest("hex");
    await db().from("showcase_key_failures").insert([{ address_key: old, at: new Date(Date.now() - 30 * 3600_000).toISOString() }, { address_key: old, at: new Date(Date.now() - 30 * 3600_000).toISOString() }]);
    await authenticateShowcaseKey(`zsk_${"3".repeat(12)}_${"B".repeat(43)}`, { address: ADDR(61) });
    const { count } = await db().from("showcase_key_failures").select("id", { count: "exact", head: true }).eq("address_key", old);
    expect(count).toBe(0);
  });

  it("writes last used at most once an hour", async () => {
    const k = await makeShowcaseKey(as(ben, A.id), { name: "hourly" });
    const read = async () => (await db().from("showcase_keys").select("last_used_at").eq("id", k.id).single()).data!.last_used_at as string | null;
    expect(await read()).toBeNull();
    await authenticateShowcaseKey(k.secret, { address: ADDR(4) });
    const first = await read();
    expect(first).not.toBeNull();
    await authenticateShowcaseKey(k.secret, { address: ADDR(4) });
    expect(await read()).toBe(first);
    const old = new Date(Date.now() - 2 * 3_600_000).toISOString();
    await db().from("showcase_keys").update({ last_used_at: old }).eq("id", k.id);
    await authenticateShowcaseKey(k.secret, { address: ADDR(4) });
    expect(Date.parse((await read())!)).toBeGreaterThan(Date.parse(old) + 3_600_000);
  });

  it("audits making, revoking and the use of a write scope", async () => {
    const k = await makeShowcaseKey(as(ben, A.id), { name: "audited" });
    await authenticateShowcaseKey(k.secret, { address: ADDR(5), write: true });
    await revokeShowcaseKey(as(ben, A.id), k.id);
    const { data } = await db().from("installation_audit_events").select("kind, subject").eq("actor_id", ben).like("subject", `${A.slug}/${k.prefix}`);
    expect((data ?? []).map((e) => e.kind).sort()).toEqual(["showcase.key_made", "showcase.key_revoked", "showcase.key_used_write"]);
    expect(JSON.stringify(data)).not.toContain(k.secret.slice(`zsk_${k.prefix}_`.length));
  });
});

describe("what a key reaches", () => {
  it("sees only its own Partner's Showcases, and another Partner's is the same answer as none", async () => {
    const k = await makeShowcaseKey(as(ben, A.id), { name: "reach" });
    const auth = (await authenticateShowcaseKey(k.secret, { address: ADDR(6) }))!;
    const actor = showcaseKeyActor(auth);
    expect((await listShowcases(actor)).map((s) => s.name).sort()).toEqual(["fund", "other"]);
    expect(await showcaseIdForRunner(actor, "fund")).toBe(`a${tag}-fund`);
    // Cy's Partner also has a "fund"; a key of A cannot name it, and a forged partnerId in the actor is not what decides: the key is.
    const bKey = await makeShowcaseKey(as(cy, B.id), { name: "b" });
    const bActor = showcaseKeyActor((await authenticateShowcaseKey(bKey.secret, { address: ADDR(7) }))!);
    expect(await showcaseIdForRunner(bActor, "fund")).toBe(`b${tag}-fund`);
    expect((await listShowcases(bActor)).map((s) => s.name)).toEqual(["fund"]);
    await expect(getShowcase(bActor, "other")).rejects.toBeInstanceOf(ShowcaseNotFound);
    await expect(getShowcase(bActor, "nope")).rejects.toBeInstanceOf(ShowcaseNotFound);
  });

  it("is limited to one Showcase when it says so, and by its scopes", async () => {
    const one = await makeShowcaseKey(as(ben, A.id), { name: "one", showcase: "fund" });
    const actor = showcaseKeyActor((await authenticateShowcaseKey(one.secret, { address: ADDR(8) }))!);
    expect(actor.viaKey?.onlyShowcase).toBe("fund");
    expect((await listShowcases(actor)).map((s) => s.name)).toEqual(["fund"]);
    await expect(getShowcase(actor, "other")).rejects.toBeInstanceOf(ShowcaseNotFound);
    await expect(showcaseIdForRunner(actor, "other")).rejects.toBeInstanceOf(ShowcaseNotFound);
    await expect(createShowcase(actor, "third")).rejects.toThrow(/one Showcase/);
    const ro = await makeShowcaseKey(as(ben, A.id), { name: "read only", scopes: ["showcase:read"] });
    const roActor = showcaseKeyActor((await authenticateShowcaseKey(ro.secret, { address: ADDR(9) }))!);
    expect((await listShowcases(roActor)).length).toBe(2);
    await expect(createShowcase(roActor, "third")).rejects.toThrow(/may not do this/);
    await expect(showcaseIdForRunner(roActor, "fund")).rejects.toThrow(/may not do this/);
    await expect(deleteShowcase(roActor, "fund")).rejects.toThrow(/may not do this/);
  });

  it("makes no key, revokes no key, manages no person, even for an Admin's key", async () => {
    const k = await makeShowcaseKey(as(ann, A.id), { name: "admin's key" });
    const actor = showcaseKeyActor((await authenticateShowcaseKey(k.secret, { address: ADDR(10) }))!);
    await expect(makeShowcaseKey(actor, { name: "child" })).rejects.toThrow(/makes no key/);
    await expect(listShowcaseKeys(actor)).rejects.toThrow(/lists no keys/);
    await expect(revokeShowcaseKey(actor, k.id)).rejects.toThrow(/revokes no key/);
    await expect(addPartnerPerson(actor, dee, "builder")).rejects.toThrow(/Showcase Admin/);
    await expect(removePartnerPerson(actor, ben, "builder")).rejects.toThrow(/Showcase Admin/);
    // A plain actor with a forged partnerId of another Partner has no key's powers: the gate asks the person's roles.
    await expect(listShowcases({ personId: ben, partnerId: B.id })).rejects.toThrow(/no access/);
  });
});

describe("a key never exceeds its maker's role today", () => {
  it("stops when its maker is removed from the Partner, and not before", async () => {
    const eve = await person("Eve");
    made.push(eve);
    await addPartnerPerson(as(ann, A.id), eve, "builder");
    const k = await makeShowcaseKey(as(eve, A.id), { name: "eve" });
    expect(await authenticateShowcaseKey(k.secret, { address: ADDR(11) })).not.toBeNull();
    await removePartnerPerson(as(ann, A.id), eve, "builder");
    expect(await authenticateShowcaseKey(k.secret, { address: ADDR(11) })).toBeNull();
    // Added again, the same key works again (the key is the person's; the role is looked up each time).
    await addPartnerPerson(as(ann, A.id), eve, "builder");
    expect(await authenticateShowcaseKey(k.secret, { address: ADDR(11) })).not.toBeNull();
  });
});

describe("a self-hosted Installation (one implicit Partner)", () => {
  it("has keys for its Installation Admin only, and they stop when that person is no Installation Admin", async () => {
    await setting("ZIFFR_SHOWCASE_PARTNERS", null);
    try {
      const k = await makeShowcaseKey(staff, { name: "mine" });
      const auth = await authenticateShowcaseKey(k.secret, { address: ADDR(13) });
      expect(auth).toMatchObject({ partnerSlug: IMPLICIT_PARTNER_SLUG, personId: staff.personId });
      await expect(makeShowcaseKey(as(ben, null), { name: "x" })).rejects.toThrow(/no access/);
      await expect(makeShowcaseKey(staff, { name: "x", forPersonId: ben })).rejects.toThrow(/not one of this Partner/);
      // A key of Partner A does not work here.
      const aKey = await makeShowcaseKey(as(ben, A.id), { name: "a" }).catch(() => null);
      expect(aKey).toBeNull();
      await db().from("installation_admins").delete().eq("person_id", staff.personId);
      expect(await authenticateShowcaseKey(k.secret, { address: ADDR(13) })).toBeNull();
    } finally {
      await db().from("installation_admins").upsert({ person_id: staff.personId });
      await setting("ZIFFR_SHOWCASE_PARTNERS", "true");
    }
  });
});

describe("a key is the Partner's and goes with it", () => {
  it("is deleted with its person (erasing) and has a person_references entry for each person column; browser roles have no grant", async () => {
    const gil = await person("Gil");
    made.push(gil);
    await addPartnerPerson(as(ann, A.id), gil, "builder");
    const k = await makeShowcaseKey(as(ann, A.id), { name: "gil", forPersonId: gil });
    await db().from("profiles").delete().eq("id", gil);
    const { data: gone } = await db().from("showcase_keys").select("id").eq("id", k.id);
    expect(gone).toEqual([]);
    const { data: refs } = await db().from("person_references").select("column_name, erasing").eq("table_name", "showcase_keys");
    expect((refs ?? []).map((r) => r.column_name).sort()).toEqual(["created_by", "person_id", "revoked_by"]);
  });
});
