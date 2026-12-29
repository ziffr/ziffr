// A Showcase Partner's screen against the real database (spec 0101 ticket 13; GLOSSARY: Showcase Partner, Showcase Key): a Builder
// reads their own keys and no people, an Admin all keys and the people, another Partner's rows never appear, a person of no Partner
// has no seat, and nothing returned holds a secret.
import { SIGNED_IN } from "./test/db-fixtures";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { listShowcaseKeys, makeShowcaseKey } from "./showcase-keys";
import { partnerPage, partnerSeatsOf, partnerShowcaseDetail } from "./showcase-partner-page";
import { partnerSessionActor } from "./showcase-partner-signin";
import { ShowcaseNotFound, addPartnerPerson, createPartner, createShowcase, type ShowcaseServiceActor } from "./showcase-service";

const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const setting = async (name: string, value: string | null) => {
  if (value === null) await db().from("installation_settings").delete().eq("name", name);
  else await must(db().from("installation_settings").upsert({ name, value }));
};
const person = async (name: string) => { const id = `t-${randomUUID()}`; await must(db().from("profiles").insert({ id, name, role: "", color: "#000" })); return id; };
const tag = randomUUID().replace(/-/g, "").slice(0, 6);
const saved: Record<string, string | null> = {};
const made: string[] = [];
let staff: { personId: string };
let ann: string, ben: string, cy: string, dee: string;
let A: { id: string }, B: { id: string };
const as = (personId: string, partnerId: string | null): ShowcaseServiceActor => ({ personId, partnerId });

beforeAll(async () => {
  for (const n of ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS"]) saved[n] = ((await db().from("installation_settings").select("value").eq("name", n).maybeSingle()).data?.value as string | undefined) ?? null;
  await setting("ZIFFR_SHOWCASES", "true");
  await setting("ZIFFR_SHOWCASE_PARTNERS", "true");
  staff = { personId: await person("Staff admin"), ...SIGNED_IN };
  await must(db().from("installation_admins").insert({ person_id: staff.personId }));
  [ann, ben, cy, dee] = await Promise.all(["Ann", "Ben", "Cy", "Dee"].map(person));
  made.push(staff.personId, ann, ben, cy, dee);
  A = await createPartner(staff, { slug: `a${tag}`, name: "Firm A", adminPersonId: ann });
  B = await createPartner(staff, { slug: `b${tag}`, name: "Firm B", adminPersonId: cy });
  await addPartnerPerson(as(ann, A.id), ben, "builder");
  await createShowcase(as(ann, A.id), "fund");
  await createShowcase(as(cy, B.id), "secret");
});
afterAll(async () => {
  await db().from("showcase_keys").delete().in("person_id", made);
  const { data: ps } = await db().from("showcase_partners").select("id").like("slug", `%${tag}`);
  for (const p of ps ?? []) await db().from("showcases").delete().eq("partner_id", p.id);
  await db().from("showcase_partners").delete().like("slug", `%${tag}`);
  await db().from("installation_admins").delete().eq("person_id", staff.personId);
  await db().from("profiles").delete().in("id", made);
  for (const [n, v] of Object.entries(saved)) await setting(n, v);
});

describe("the Partner's screen reads only the Partner's own", () => {
  it("gives a Builder their own keys and no people, an Admin every key and the people, and neither another Partner's rows", async () => {
    const secret = (await makeShowcaseKey(as(ben, A.id), { name: "ben laptop" })).secret;
    await makeShowcaseKey(as(ann, A.id), { name: "ann laptop" });
    await makeShowcaseKey(as(cy, B.id), { name: "cy laptop" });
    const b = await partnerPage(as(ben, A.id));
    expect(b.isAdmin).toBe(false);
    expect(b.people).toBeNull();
    expect(b.keys.map((k) => k.name)).toEqual(["ben laptop"]);
    expect(b.showcases.map((s) => s.name)).toEqual(["fund"]);
    expect(b.showcases[0].daysLeft).toBeGreaterThan(50);
    const a = await partnerPage(as(ann, A.id));
    expect(a.keys.map((k) => k.name).sort()).toEqual(["ann laptop", "ben laptop"]);
    expect(a.people?.map((p) => p.name).sort()).toEqual(["Ann", "Ben"]);
    expect(JSON.stringify([a, b])).not.toContain(secret);
    expect(JSON.stringify([a, b])).not.toMatch(/secret_hash|zsk_/);
  });

  it("refuses a person of no Partner and a Partner's id that is not theirs; another Partner's Showcase is not found", async () => {
    await expect(partnerPage(as(dee, A.id))).rejects.toThrow();
    await expect(partnerPage(as(ben, B.id))).rejects.toThrow();
    await expect(partnerShowcaseDetail(as(ann, A.id), "secret")).rejects.toBeInstanceOf(ShowcaseNotFound);
    const own = await partnerShowcaseDetail(as(ann, A.id), "fund");
    expect(own.visits.total).toBe(0);
    expect(own.words).toEqual([]);
  });

  it("lists a person's seats from the table, not from the request", async () => {
    expect((await partnerSeatsOf({ personId: ben })).map((s) => [s.partner.name, s.isAdmin])).toEqual([["Firm A", false]]);
    expect((await partnerSeatsOf({ personId: ann })).map((s) => s.isAdmin)).toEqual([true]);
    expect(await partnerSeatsOf({ personId: dee })).toEqual([]);
  });

  it("shows the screen to a sign-in link's session with no keys and no people, and names an Admin an Admin", async () => {
    const session = (personId: string) => partnerSessionActor({ personId, partnerId: A.id, expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    const a = await partnerPage(session(ann));
    expect(a.isAdmin).toBe(true);
    expect(a.keys).toEqual([]);
    expect(a.people).toBeNull();
    expect(a.showcases.map((s) => s.name)).toEqual(["fund"]);
    const b = await partnerPage(session(ben));
    expect(b.isAdmin).toBe(false);
    expect([b.keys, b.people]).toEqual([[], null]);
    expect((await partnerShowcaseDetail(session(ben), "fund")).words).toEqual([]);
    await expect(listShowcaseKeys(session(ann))).rejects.toThrow("A key lists no keys.");
    await expect(partnerPage(session(dee))).rejects.toThrow();
  });
});
