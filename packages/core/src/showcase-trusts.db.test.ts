// Showcase Trusts against the real database (spec 0102 ticket 8a; GLOSSARY: Showcase Trust, Linked Showcase): only a Showcase Admin
// as a person makes and ends one, a Builder and a key do not, another Partner's Showcase answers "no such Showcase", one Showcase has
// one Trust, the database refuses a Trust the core would not make, it goes with its Showcase and its Partner, a suspended Partner
// changes nothing, and every change is in the Installation audit.
import { SIGNED_IN } from "./test/db-fixtures";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { makeShowcaseKey, authenticateShowcaseKey, showcaseKeyActor } from "./showcase-keys";
import { IMPLICIT_PARTNER_SLUG, ShowcaseNotFound, addPartnerPerson, createPartner, createShowcase, deleteShowcase, suspendPartner, type ShowcaseServiceActor } from "./showcase-service";
import { addShowcaseTrust, listShowcaseTrusts, removeShowcaseTrust, unlinkShowcase, type ShowcaseTrustInput } from "./showcase-trusts";
import { runTrustCommand } from "./showcase-trusts-cli";

const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data as NonNullable<T>; };
const setting = async (name: string, value: string | null) => {
  if (value === null) await db().from("installation_settings").delete().eq("name", name);
  else await must(db().from("installation_settings").upsert({ name, value }));
};
const person = async (name: string) => { const id = `t-${randomUUID()}`; await must(db().from("profiles").insert({ id, name, role: "", color: "#000", email: `${id}@example.invalid` })); return id; };
const made: string[] = [];
const tag = randomUUID().replace(/-/g, "").slice(0, 6);
const saved: Record<string, string | null> = {};
let staff: { personId: string };
let ann: string, ben: string, cy: string; // ann admin of A, ben builder of A, cy admin of B
let A: { id: string; slug: string }, B: { id: string };
const as = (personId: string, partnerId: string | null): ShowcaseServiceActor => ({ personId, partnerId });
const trust = (change: Partial<ShowcaseTrustInput> = {}): ShowcaseTrustInput => ({ repository: "orion-studio/showcases", repositoryId: 123, ownerId: 456, refs: ["refs/heads/main"], workflow: ".github/workflows/showcase.yml@refs/heads/main", environment: "showcase-live", preview: true, ...change });
const rows = async (showcase: string) => (await must(db().from("showcase_trusts").select("id, showcases!inner(name)").eq("showcases.name", showcase).eq("partner_id", A.id))) as unknown[];

beforeAll(async () => {
  for (const n of ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS"]) saved[n] = ((await db().from("installation_settings").select("value").eq("name", n).maybeSingle()).data?.value as string | undefined) ?? null;
  await setting("ZIFFR_SHOWCASES", "true");
  await setting("ZIFFR_SHOWCASE_PARTNERS", "true");
  staff = { personId: await person("Staff admin"), ...SIGNED_IN };
  await must(db().from("installation_admins").insert({ person_id: staff.personId }));
  [ann, ben, cy] = await Promise.all(["Ann", "Ben", "Cy"].map(person));
  made.push(staff.personId, ann, ben, cy);
  A = await createPartner(staff, { slug: `a${tag}`, name: "Firm A", adminPersonId: ann });
  B = await createPartner(staff, { slug: `b${tag}`, name: "Firm B", adminPersonId: cy });
  await addPartnerPerson(as(ann, A.id), ben, "builder");
  for (const n of ["fund", "other", "gone", "fourth"]) await createShowcase(as(ann, A.id), n);
  await createShowcase(as(cy, B.id), "fund");
});
afterAll(async () => {
  await db().from("showcase_keys").delete().in("person_id", made);
  for (const slug of [`%${tag}`, IMPLICIT_PARTNER_SLUG]) {
    const { data: ps } = await db().from("showcase_partners").select("id").like("slug", slug);
    for (const p of ps ?? []) await db().from("showcases").delete().eq("partner_id", p.id);
  }
  await db().from("showcase_partners").delete().like("slug", `%${tag}`);
  await db().from("installation_audit_events").delete().in("actor_id", made);
  await db().from("installation_admins").delete().eq("person_id", staff.personId);
  await db().from("profiles").delete().in("id", made);
  for (const [n, v] of Object.entries(saved)) await setting(n, v);
});

describe("who may make, read and end a Trust", () => {
  it("lets the Partner's Admin make one, and lists it for the Admin and a Builder", async () => {
    const t = await addShowcaseTrust(as(ann, A.id), "fund", trust());
    expect(t).toMatchObject({ showcase: "fund", repository: "orion-studio/showcases", repositoryId: 123, ownerId: 456, refs: ["refs/heads/main"], environment: "showcase-live", preview: true, maxPreviews: 3, createdBy: ann, issuer: "https://token.actions.githubusercontent.com" });
    expect((await listShowcaseTrusts(as(ann, A.id))).map((x) => x.showcase)).toEqual(["fund"]);
    expect((await listShowcaseTrusts(as(ben, A.id), "fund"))[0].repository).toBe("orion-studio/showcases");
    expect(await listShowcaseTrusts(as(ben, A.id), "other")).toEqual([]);
  });
  it("refuses a Builder, a key (even the Admin's own) and a person of another Partner, with no change", async () => {
    await expect(addShowcaseTrust(as(ben, A.id), "other", trust())).rejects.toThrow(/Showcase Admin/);
    const key = await makeShowcaseKey(as(ann, A.id), { name: "ci", scopes: ["showcase:read", "showcase:build"] });
    const auth = (await authenticateShowcaseKey(key.secret, { address: "192.0.2.90" }))!;
    await expect(addShowcaseTrust(showcaseKeyActor(auth), "other", trust())).rejects.toThrow(/key makes no Trust/);
    await expect(removeShowcaseTrust(showcaseKeyActor(auth), "fund")).rejects.toThrow(/key ends no Trust/);
    await expect(unlinkShowcase(showcaseKeyActor(auth), "fund")).rejects.toThrow(/key ends no Trust/);
    await expect(addShowcaseTrust(as(cy, A.id), "other", trust())).rejects.toThrow(/no access/);
    expect(await rows("other")).toEqual([]);
    // A key may read: its limit to one Showcase holds.
    const one = (await authenticateShowcaseKey((await makeShowcaseKey(as(ann, A.id), { name: "one", showcase: "other" })).secret, { address: "192.0.2.91" }))!;
    expect(await listShowcaseTrusts(showcaseKeyActor(one))).toEqual([]);
    await expect(listShowcaseTrusts(showcaseKeyActor(one), "fund")).rejects.toBeInstanceOf(ShowcaseNotFound);
  });
  it("gives another Partner's Showcase and a missing one the same answer, for every operation", async () => {
    const cyActor = as(cy, B.id);
    for (const name of ["other", "nope", "Bad Name", "", "../x"]) {
      await expect(addShowcaseTrust(cyActor, name, trust())).rejects.toBeInstanceOf(ShowcaseNotFound);
      await expect(removeShowcaseTrust(cyActor, name)).rejects.toBeInstanceOf(ShowcaseNotFound);
      await expect(listShowcaseTrusts(cyActor, name)).rejects.toBeInstanceOf(ShowcaseNotFound);
    }
    // B's "fund" is not A's: A's Trust is neither seen nor ended from B.
    expect(await listShowcaseTrusts(cyActor)).toEqual([]);
    await expect(removeShowcaseTrust(cyActor, "fund")).rejects.toThrow(/no Trust/);
    expect(await rows("fund")).toHaveLength(1);
  });
  it("lets an Installation Admin administer a Partner", async () => {
    await addShowcaseTrust(as(staff.personId, A.id), "fourth", trust({ repositoryId: 7 }));
    await removeShowcaseTrust(as(staff.personId, A.id), "fourth");
  });
});

describe("one Trust a Showcase, checked twice", () => {
  it("refuses a second Trust until the first is ended, and ends it once", async () => {
    await expect(addShowcaseTrust(as(ann, A.id), "fund", trust({ repositoryId: 999 }))).rejects.toThrow(/already has a Trust/);
    expect((await listShowcaseTrusts(as(ann, A.id), "fund"))[0].repositoryId).toBe(123);
    await addShowcaseTrust(as(ann, A.id), "other", trust());
    await removeShowcaseTrust(as(ann, A.id), "other");
    await expect(removeShowcaseTrust(as(ann, A.id), "other")).rejects.toThrow(/no Trust/);
    await expect(unlinkShowcase(as(ann, A.id), "other")).rejects.toThrow(/no Trust/);
    // The Showcase stays: it is only unlinked.
    expect((await must(db().from("showcases").select("name").eq("partner_id", A.id).eq("name", "other"))).length).toBe(1);
  });
  it("refuses bad values with a plain sentence and stores nothing", async () => {
    await expect(addShowcaseTrust(as(ann, A.id), "other", trust({ refs: ["refs/heads/*"] }))).rejects.toThrow(/exactly/);
    await expect(addShowcaseTrust(as(ann, A.id), "other", trust({ repositoryId: "1; drop table x" }))).rejects.toThrow(/numeric id/);
    await expect(addShowcaseTrust(as(ann, A.id), "other", trust({ workflow: ".github/workflows/x.yml@refs/tags/v1" }))).rejects.toThrow(/workflow/);
    expect(await rows("other")).toEqual([]);
  });
  it("is held by the database as well: a row the core would not make is refused", async () => {
    const { data: s } = await db().from("showcases").select("id").eq("partner_id", A.id).eq("name", "other").single();
    const base = { partner_id: A.id, showcase_id: s!.id, repository: "o/r", repository_id: 1, github_account_id: 2, refs: ["refs/heads/main"], workflow: ".github/workflows/a.yml@refs/heads/main" };
    for (const bad of [{ refs: ["refs/heads/*"] }, { refs: ["refs/tags/v1"] }, { refs: ["refs/heads/a..b"] }, { refs: [] }, { refs: ["refs/heads/main", null] }, { partner_id: B.id }, { repository: "o r" }, { repository_id: 0 }, { github_account_id: -1 }, { workflow: "a.yml" }, { environment: "a b" }, { max_previews: 11 }, { issuer: "https://evil.example" }]) {
      const { error } = await db().from("showcase_trusts").insert({ ...base, ...bad });
      expect(error, JSON.stringify(bad)).not.toBeNull();
    }
    expect((await must(db().from("showcase_trusts").insert(base).select("id"))).length).toBe(1);
    await db().from("showcase_trusts").delete().eq("showcase_id", s!.id);
  });
  const url = process.env.SUPABASE_URL, anon = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  // Skipped out loud (shown as skipped) when the address or the browser key is not set, never passing silently.
  it.skipIf(!url || !anon)("is not readable by the browser's roles", async () => {
    const res = await fetch(`${url}/rest/v1/showcase_trusts?select=id`, { headers: { apikey: anon!, Authorization: `Bearer ${anon}` } });
    expect(res.ok ? await res.json() : []).toEqual([]);
  });
});

describe("what ends a Trust, and the audit", () => {
  it("goes with its Showcase, and with its Partner", async () => {
    await addShowcaseTrust(as(ann, A.id), "gone", trust());
    const { data: s } = await db().from("showcases").select("id").eq("partner_id", A.id).eq("name", "gone").single();
    await deleteShowcase(as(ann, A.id), "gone");
    expect(await must(db().from("showcase_trusts").select("id").eq("showcase_id", s!.id))).toEqual([]);
    await addShowcaseTrust(as(cy, B.id), "fund", trust({ repository: "b-firm/x" }));
    await db().from("showcases").delete().eq("partner_id", B.id);
    expect(await must(db().from("showcase_trusts").select("id").eq("partner_id", B.id))).toEqual([]);
  });
  it("changes nothing for a suspended Partner", async () => {
    await suspendPartner(staff, A.id, true);
    await expect(addShowcaseTrust(as(ann, A.id), "other", trust())).rejects.toThrow(/suspended/);
    await expect(removeShowcaseTrust(as(ann, A.id), "fund")).rejects.toThrow(/suspended/);
    await expect(listShowcaseTrusts(as(ann, A.id))).rejects.toThrow(/suspended/);
    await suspendPartner(staff, A.id, false);
    expect(await rows("fund")).toHaveLength(1);
  });
  it("is audited: added, removed and unlinked, with the Showcase's name and no repository or id", async () => {
    await unlinkShowcase(as(ann, A.id), "fund");
    await addShowcaseTrust(as(ann, A.id), "fund", trust());
    await removeShowcaseTrust(as(ann, A.id), "fund");
    const { data } = await db().from("installation_audit_events").select("kind, subject").eq("actor_id", ann).like("kind", "showcase.%rust%").order("id");
    const kinds = (data ?? []).map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(["showcase.trust_added", "showcase.trust_removed"]));
    const { data: un } = await db().from("installation_audit_events").select("kind, subject").eq("actor_id", ann).eq("kind", "showcase.unlinked");
    expect(un?.[0].subject).toBe(`a${tag}/fund`);
    for (const e of [...(data ?? []), ...(un ?? [])]) expect(String(e.subject).replace(tag, "")).not.toMatch(/orion|123|456/); // the random hex tag may hold digits; the check is for the repository and ids
  });
});

describe("the command", () => {
  it("adds, lists, removes and unlinks as a named person, and refuses a Builder", async () => {
    const email = async (id: string) => String((await must(db().from("profiles").select("email").eq("id", id).single())).email);
    const base = ["--partner", A.slug];
    const add = ["trust", "add", "fund", "--as", await email(ann), ...base, "--repo", "orion-studio/showcases", "--repo-id", "5", "--owner-id", "6", "--ref", "refs/heads/main", "--workflow", ".github/workflows/showcase.yml@refs/heads/main", "--preview"];
    expect(await runTrustCommand(["trust", "add", "fund", "--as", await email(ben), ...base, ...add.slice(6 + base.length)])).toMatchObject({ code: 1 });
    const added = await runTrustCommand(add);
    expect(added.code).toBe(0);
    expect(added.out.join(" ")).toMatch(/fund is linked to orion-studio\/showcases/);
    expect((await runTrustCommand(["trust", "list", "fund", "--as", await email(ben), ...base])).out.join(" ")).toMatch(/linked to/);
    expect(await runTrustCommand(["trust", "add", "fund", "--as", await email(ann), ...base, "--repo", "x/y"])).toMatchObject({ code: 1 });
    expect(await runTrustCommand(["unlink", "fund", "--as", await email(ann), ...base])).toMatchObject({ code: 0 });
    expect((await runTrustCommand(["trust", "list", "fund", "--as", await email(ann), ...base])).out.join(" ")).toMatch(/no Trust/);
    expect(await runTrustCommand(["trust", "remove", "fund", "--as", await email(ann), "--partner", "nopartner"])).toMatchObject({ code: 1 });
    expect(await runTrustCommand(["trust", "list"])).toMatchObject({ code: 2 });
  });
});
