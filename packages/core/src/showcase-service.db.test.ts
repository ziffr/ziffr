// The Showcase service's ownership layer against the real database (spec 0101, ticket 3; GLOSSARY: Showcase Partner, Showcase
// Admin, Showcase Builder): two Partners with one Showcase name, the one answer across Partners, roles, the staff Partner, the
// self-hosted implicit Partner, deleting a Partner, and no write path from a browser's roles.
import { SIGNED_IN } from "./test/db-fixtures";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { db } from "./db";
import {
  IMPLICIT_PARTNER_SLUG, NO_SUCH_SHOWCASE, ShowcaseNotFound, addPartnerPerson, createPartner, createShowcase, deletePartner, deleteShowcase, getShowcase,
  listPartnerPeople, listPartners, listShowcases, removePartnerPerson, showcaseIdForRunner, suspendPartner, type ShowcaseServiceActor,
} from "./showcase-service";

const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const setting = async (name: string, value: string | null) => {
  if (value === null) await db().from("installation_settings").delete().eq("name", name);
  else await must(db().from("installation_settings").upsert({ name, value }));
};
const person = async (name: string) => { const id = `t-${randomUUID()}`; await must(db().from("profiles").insert({ id, name, role: "", color: "#000" })); return id; };
const made: string[] = [];
const tag = randomUUID().replace(/-/g, "").slice(0, 6);
let staff: { personId: string }; // an Installation Admin
const saved: Record<string, string | null> = {};
let ann: string, ben: string, cy: string, dee: string, ed: string; // ann admin of A, ben builder of A, cy admin of B, dee nobody, ed admin of A and B's builder
let A: { id: string }, B: { id: string };
const as = (personId: string, partnerId: string | null): ShowcaseServiceActor => ({ personId, partnerId });
const NAME = "fund";

beforeAll(async () => {
  for (const n of ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS"]) saved[n] = ((await db().from("installation_settings").select("value").eq("name", n).maybeSingle()).data?.value as string | undefined) ?? null;
  await setting("ZIFFR_SHOWCASES", "true");
  await setting("ZIFFR_SHOWCASE_PARTNERS", "true");
  staff = { personId: await person("Staff admin"), ...SIGNED_IN };
  await must(db().from("installation_admins").insert({ person_id: staff.personId }));
  [ann, ben, cy, dee, ed] = await Promise.all(["Ann", "Ben", "Cy", "Dee", "Ed"].map(person));
  made.push(staff.personId, ann, ben, cy, dee, ed);
  A = await createPartner(staff, { slug: `a${tag}`, name: "Firm A", adminPersonId: ann });
  B = await createPartner(staff, { slug: `b${tag}`, name: "Firm B", adminPersonId: cy });
  await addPartnerPerson(as(ann, A.id), ben, "builder");
});
afterAll(async () => {
  // A Partner goes only when empty: its records and anything marked with its slug first.
  await db().from("workspaces").delete().like("showcase_id", `%${tag}-%`);
  await db().from("organisations").delete().like("showcase_id", `%${tag}-%`);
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

describe("Partners own Showcases", () => {
  it("lets two Partners use the same Showcase name without colliding, with ids the database prefixes", async () => {
    await createShowcase(as(ann, A.id), NAME);
    await createShowcase(as(cy, B.id), NAME);
    const ia = await showcaseIdForRunner(as(ann, A.id), NAME);
    const ib = await showcaseIdForRunner(as(cy, B.id), NAME);
    expect(ia).toBe(`a${tag}-fund`);
    expect(ib).toBe(`b${tag}-fund`);
    expect(ia).not.toBe(ib);
    await expect(createShowcase(as(ann, A.id), NAME)).rejects.toThrow(/taken/);
  });

  it("answers one way for another Partner's Showcase and for none, on get, list, delete and the Runner's id", async () => {
    await createShowcase(as(ann, A.id), "only-a");
    const bAsks = as(cy, B.id);
    for (const ask of [
      () => getShowcase(bAsks, "only-a"), () => deleteShowcase(bAsks, "only-a"), () => showcaseIdForRunner(bAsks, "only-a"),
      () => getShowcase(bAsks, "nothing-here"), () => deleteShowcase(bAsks, "nothing-here"), () => showcaseIdForRunner(bAsks, "nothing-here"),
    ]) {
      const e = await ask().then(() => null, (x: unknown) => x);
      expect(e).toBeInstanceOf(ShowcaseNotFound);
      expect((e as Error).message).toBe(NO_SUCH_SHOWCASE);
    }
    expect((await listShowcases(bAsks)).map((s) => s.name)).toEqual([NAME]);
    // The record is still there for its own Partner.
    expect((await getShowcase(as(ann, A.id), "only-a")).name).toBe("only-a");
  });

  it("keeps a person of one Partner out of another, and out of a Partner they only name", async () => {
    // Dee is nobody's; Cy belongs to B and names A.
    await expect(listShowcases(as(dee, A.id))).rejects.toThrow(/no access/);
    await expect(listShowcases(as(cy, A.id))).rejects.toThrow(/no access/);
    await expect(getShowcase(as(cy, A.id), NAME)).rejects.toThrow(/no access/);
    await expect(listShowcases(as(ann, null))).rejects.toThrow(/no access/);
    await expect(listShowcases(as(ann, "not-an-id"))).rejects.toThrow(/no access/);
    // Nor does naming a Partner give the Admin of another the right to add people to it.
    await expect(addPartnerPerson(as(cy, A.id), dee, "builder")).rejects.toThrow(/no access/);
  });

  it("lets a Builder build but not administer, and an Admin do both", async () => {
    await expect(createShowcase(as(ben, A.id), "by-ben")).resolves.toMatchObject({ name: "by-ben" });
    expect((await listShowcases(as(ben, A.id))).map((s) => s.name)).toContain(NAME);
    await expect(addPartnerPerson(as(ben, A.id), dee, "builder")).rejects.toThrow(/Admin/);
    await expect(removePartnerPerson(as(ben, A.id), ann, "admin")).rejects.toThrow(/Admin/);
    await expect(listPartnerPeople(as(ben, A.id))).rejects.toThrow(/Admin/);
    await deleteShowcase(as(ben, A.id), "by-ben");
    await addPartnerPerson(as(ann, A.id), ed, "builder");
    await addPartnerPerson(as(ann, A.id), ed, "admin"); // one person, both roles
    expect((await listPartnerPeople(as(ann, A.id))).filter((p) => p.personId === ed).map((p) => p.role).sort()).toEqual(["admin", "builder"]);
    await removePartnerPerson(as(ann, A.id), ed, "admin");
    await expect(removePartnerPerson(as(ann, A.id), ann, "admin")).rejects.toThrow(/at least one/);
    await expect(addPartnerPerson(as(ann, A.id), "no-such-person", "builder")).rejects.toThrow(/cannot be added/);
  });

  it("holds the quota", async () => {
    const { data } = await db().from("showcase_partners").insert({ slug: `q${tag}`, name: "Tiny", max_showcases: 1 }).select("id").single();
    await must(db().from("showcase_partner_people").insert({ partner_id: data!.id, person_id: dee, role: "builder" }));
    await createShowcase(as(dee, data!.id as string), "one");
    await expect(createShowcase(as(dee, data!.id as string), "two")).rejects.toThrow(/may have 1 Showcases/);
    await expect(createShowcase(as(dee, data!.id as string), "x".repeat(39))).rejects.toThrow(/too long|may have/);
    await expect(createShowcase(as(dee, data!.id as string), "Bad Name")).rejects.toThrow(/lower-case/);
  });

  it("refuses a suspended Partner's people, and lets an Installation Admin act for a Partner without being its person", async () => {
    await suspendPartner(staff, B.id, true);
    await expect(listShowcases(as(cy, B.id))).rejects.toThrow(/suspended/);
    await suspendPartner(staff, B.id, false);
    await expect(listShowcases(as(cy, B.id))).resolves.toHaveLength(1);
    // The Installation Admin names Partner A and acts as its Admin; a plain person cannot suspend.
    await expect(listPartnerPeople(as(staff.personId, A.id))).resolves.toBeTruthy();
    await expect(suspendPartner({ personId: ann }, A.id, true)).rejects.toThrow(/Installation Admins/);
    await expect(createPartner({ personId: ann }, { slug: `z${tag}`, name: "No" })).rejects.toThrow(/Installation Admins/);
    // An Installation Admin with an old sign-in changes no Partner.
    const old = { personId: staff.personId } as ShowcaseServiceActor;
    await expect(createPartner(old, { slug: `y${tag}`, name: "No" })).rejects.toThrow(/sign in again/);
    await expect(suspendPartner(old, A.id, true)).rejects.toThrow(/sign in again/);
    await expect(deletePartner(old, A.id)).rejects.toThrow(/sign in again/);
    const all = await listPartners(staff);
    expect(all.find((p) => p.id === A.id)?.showcases).toBeGreaterThan(0);
  });

  it("refuses every Partner call to a key, even one made by an Installation Admin", async () => {
    const k = { ...staff, viaKey: { scopes: ["showcase:read"], onlyShowcase: null } } as never;
    await expect(createPartner(k, { slug: `y${tag}`, name: "No" })).rejects.toThrow(/key/);
    await expect(suspendPartner(k, A.id, true)).rejects.toThrow(/key/);
    await expect(deletePartner(k, A.id)).rejects.toThrow(/key/);
    await expect(listPartners(k)).rejects.toThrow(/key/);
  });

  it("makes the staff Partner by the migration, and never deletes it", async () => {
    const all = await listPartners(staff);
    const ziffr = all.find((p) => p.slug === "ziffr");
    expect(ziffr).toMatchObject({ name: "Ziffr", status: "active", maxShowcases: 100 });
    await expect(deletePartner(staff, ziffr!.id)).rejects.toThrow(/stays/);
    await expect(createPartner(staff, { slug: "own", name: "Clash" })).rejects.toThrow(/slug/);
  });

  it("gives a self-hosted Installation one implicit Partner for its Installation Admin, and nobody else", async () => {
    await setting("ZIFFR_SHOWCASE_PARTNERS", null);
    const me = { personId: staff.personId } as ShowcaseServiceActor;
    const rec = await createShowcase({ ...me, partnerId: B.id /* ignored */ }, "mine");
    expect(rec.name).toBe("mine");
    expect(await showcaseIdForRunner(me, "mine")).toBe(`${IMPLICIT_PARTNER_SLUG}-mine`);
    // It does not see the hosted Partners' Showcases, even by naming them.
    await expect(getShowcase({ ...me, partnerId: A.id }, NAME)).rejects.toBeInstanceOf(ShowcaseNotFound);
    // A person who is not an Installation Admin has nothing, whatever Partner they are a member of.
    await expect(listShowcases(as(ann, A.id))).rejects.toThrow(/no access/);
    await expect(createShowcase(as(dee, null), "nope")).rejects.toThrow(/no access/);
    await deleteShowcase(me, "mine");
    await setting("ZIFFR_SHOWCASE_PARTNERS", "true");
  });

  it("refuses everything where Showcases are off", async () => {
    await setting("ZIFFR_SHOWCASES", "false");
    await expect(listShowcases(as(ann, A.id))).rejects.toThrow(/switched off/);
    await expect(createPartner(staff, { slug: `y${tag}`, name: "Off" })).rejects.toThrow(/switched off/);
    await setting("ZIFFR_SHOWCASES", "true");
  });

  it("deletes a Partner once it is empty, and leaves another Partner's alone", async () => {
    const p = await createPartner(staff, { slug: `d${tag}`, name: "Doomed", adminPersonId: dee });
    await createShowcase(as(dee, p.id), "gone");
    await createShowcase(as(dee, p.id), "gone-too");
    // Showcase records first: the Partner is refused while it has any.
    await expect(deletePartner(staff, p.id)).rejects.toThrow(/tear its Showcases down/i);
    await deleteShowcase(as(dee, p.id), "gone");
    await deleteShowcase(as(dee, p.id), "gone-too");
    expect(await deletePartner(staff, p.id)).toEqual({ showcases: 0 });
    const { data } = await db().from("showcases").select("showcase_id").like("showcase_id", `d${tag}-%`);
    expect(data).toEqual([]);
    expect((await db().from("showcase_partner_people").select("person_id").eq("partner_id", p.id)).data).toEqual([]);
    expect((await getShowcase(as(ann, A.id), NAME)).name).toBe(NAME);
  });

  it("refuses to delete a Partner or a Showcase record while Workspaces, Organisations or visits still carry the id, and never gives a deleted slug away", async () => {
    const p = await createPartner(staff, { slug: `e${tag}`, name: "Leaves things", adminPersonId: dee });
    await createShowcase(as(dee, p.id), "left");
    const id = `e${tag}-left`;
    await must(db().from("organisations").insert({ name: "Left org", showcase_id: id }));
    // The record may not go while its Organisation is there, so the name cannot be re-used before teardown.
    await expect(deleteShowcase(as(dee, p.id), "left")).rejects.toThrow(/tear it down first/i);
    await db().from("organisations").delete().eq("showcase_id", id);
    await deleteShowcase(as(dee, p.id), "left");
    // Something marked with the slug is left (a visit-less Organisation of a record already gone): the Partner stays.
    await must(db().from("organisations").insert({ name: "Orphan org", showcase_id: id }));
    await expect(deletePartner(staff, p.id)).rejects.toThrow(/tear its Showcases down/i);
    await db().from("organisations").delete().eq("showcase_id", id);
    await deletePartner(staff, p.id);
    // The slug is reserved: a later Partner cannot inherit the ids.
    await expect(createPartner(staff, { slug: `e${tag}`, name: "Heir" })).rejects.toThrow(/reserved/);
  });

  it("refuses a derived id that a Workspace, an Organisation or a visit already carries", async () => {
    const org = await must(db().from("organisations").insert({ name: "Made by the command line", showcase_id: `a${tag}-peer` }).select("id").single());
    expect(org).toBeTruthy();
    await expect(createShowcase(as(ann, A.id), "peer")).rejects.toThrow(/already used/);
    await db().from("organisations").delete().eq("showcase_id", `a${tag}-peer`);
    await expect(createShowcase(as(ann, A.id), "peer")).resolves.toMatchObject({ name: "peer" });
    // Written straight in, the database refuses it too.
    await db().from("showcases").delete().eq("partner_id", A.id).eq("name", "peer");
    await must(db().from("organisations").insert({ name: "Again", showcase_id: `a${tag}-peer` }));
    await expect(db().from("showcases").insert({ partner_id: A.id, name: "peer" }).throwOnError()).rejects.toThrow();
    await db().from("organisations").delete().eq("showcase_id", `a${tag}-peer`);
  });

  it("holds the quota under a race, and the last Admin under a race", async () => {
    const { data } = await db().from("showcase_partners").insert({ slug: `r${tag}`, name: "Race", max_showcases: 1 }).select("id").single();
    await must(db().from("showcase_partner_people").insert({ partner_id: data!.id, person_id: dee, role: "builder" }));
    const results = await Promise.allSettled(["r1", "r2", "r3", "r4"].map((n) => createShowcase(as(dee, data!.id as string), n)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const { count } = await db().from("showcases").select("id", { count: "exact", head: true }).eq("partner_id", data!.id);
    expect(count).toBe(1);
    // Two Admins take each other's role at the same moment: one stays.
    const pair = await createPartner(staff, { slug: `s${tag}`, name: "Pair", adminPersonId: dee });
    await addPartnerPerson(as(dee, pair.id), ed, "admin");
    const out = await Promise.allSettled([removePartnerPerson(as(dee, pair.id), ed, "admin"), removePartnerPerson(as(ed, pair.id), dee, "admin")]);
    expect(out.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const left = (await listPartnerPeople(as(staff.personId, pair.id))).filter((r) => r.role === "admin");
    expect(left).toHaveLength(1);
  });

  it("never suspends the implicit Partner", async () => {
    await setting("ZIFFR_SHOWCASE_PARTNERS", null);
    await createShowcase({ personId: staff.personId }, "implicit-one");
    const { data } = await db().from("showcase_partners").select("id").eq("slug", IMPLICIT_PARTNER_SLUG).single();
    await expect(suspendPartner(staff, data!.id as string, true)).rejects.toThrow(/stays active/);
    await deleteShowcase({ personId: staff.personId }, "implicit-one");
    await setting("ZIFFR_SHOWCASE_PARTNERS", "true");
  });

  it("refuses to change what is fixed: a Partner's slug, a Showcase's owner and name, an overlong id", async () => {
    await expect(db().from("showcase_partners").update({ slug: `x${tag}` }).eq("id", A.id).throwOnError()).rejects.toThrow();
    await expect(db().from("showcases").update({ partner_id: B.id }).eq("name", "only-a").throwOnError()).rejects.toThrow();
    await expect(db().from("showcases").update({ name: "renamed" }).eq("name", "only-a").throwOnError()).rejects.toThrow();
    // Written straight in, the id is still the database's: whatever a writer sets is replaced.
    const { data } = await db().from("showcases").insert({ partner_id: A.id, name: "typed", showcase_id: "other-fake" }).select("showcase_id").single();
    expect(data?.showcase_id).toBe(`a${tag}-typed`);
    await expect(db().from("showcases").insert({ partner_id: A.id, name: "y".repeat(38) }).throwOnError()).rejects.toThrow();
  });

  it("has no path from a browser: the browser's roles read and write none of the three tables", async () => {
    let anonKey = process.env.SUPABASE_ANON_KEY;
    if (!anonKey) {
      try { anonKey = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })).ANON_KEY; } catch { anonKey = undefined; }
    }
    if (!anonKey) return;
    const anon = createClient(process.env.SUPABASE_URL!, anonKey, { auth: { persistSession: false } });
    for (const t of ["showcase_partners", "showcase_partner_people", "showcases"]) {
      const read = await anon.from(t).select("*").limit(1);
      expect(read.error, `${t} read`).not.toBeNull();
      const write = await anon.from(t).insert({ name: "x" });
      expect(write.error, `${t} write`).not.toBeNull();
    }
  });
});
