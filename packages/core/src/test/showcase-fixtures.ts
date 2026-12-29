// Test fixtures for the Showcase service's admin API (spec 0101; GLOSSARY: Showcase Key): two Partners with a Showcase each, the
// Installation settings that switch the API on, and clean-up, so the web app's route tests need no database access of their own.
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { createPartner, createShowcase } from "../showcase-service";
import { SIGNED_IN } from "./db-fixtures";

const SETTINGS = ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS", "ZIFFR_SHOWCASE_API", "ZIFFR_SHOWCASE_OIDC", "ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR"];
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const setting = async (name: string, value: string | null) => {
  if (value === null) await db().from("installation_settings").delete().eq("name", name);
  else await must(db().from("installation_settings").upsert({ name, value }));
};
const person = async (name: string) => { const id = `t-${randomUUID()}`; await must(db().from("profiles").insert({ id, name, role: "", color: "#000" })); return id; };

/** The API switched on and two Partners, A with a Showcase "fund" and B with "secret-of-b", each with an Admin; `cleanup` undoes it all. */
export async function showcasePartners() {
  const tag = randomUUID().replace(/-/g, "").slice(0, 6);
  const saved: Record<string, string | null> = {};
  for (const n of SETTINGS) saved[n] = ((await db().from("installation_settings").select("value").eq("name", n).maybeSingle()).data?.value as string | undefined) ?? null;
  for (const n of ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS", "ZIFFR_SHOWCASE_API"]) await setting(n, "true");
  await setting("ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR", "1000");
  const staff = await person("Staff");
  await must(db().from("installation_admins").insert({ person_id: staff }));
  const [ann, cy] = [await person("Ann"), await person("Cy")];
  const A = await createPartner({ personId: staff, ...SIGNED_IN }, { slug: `a${tag}`, name: "Firm A", adminPersonId: ann });
  const B = await createPartner({ personId: staff, ...SIGNED_IN }, { slug: `b${tag}`, name: "Firm B", adminPersonId: cy });
  await createShowcase({ personId: ann, partnerId: A.id }, "fund");
  await createShowcase({ personId: cy, partnerId: B.id }, "secret-of-b");
  const people = [staff, ann, cy];
  return {
    /** An Installation Admin who is a member of no Partner. */
    staff,
    A: { id: A.id, admin: { personId: ann, partnerId: A.id } },
    B: { id: B.id, admin: { personId: cy, partnerId: B.id } },
    /** Makes a key count as run out. */
    async expireKey(keyId: string) { await must(db().from("showcase_keys").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", keyId)); },
    /** Switches the API off or on, or sets one quota column of Partner A (route tests may not touch the database). */
    async setApi(on: boolean) { await setting("ZIFFR_SHOWCASE_API", on ? "true" : "false"); },
    /** Switches the CI token exchange off or on. */
    async setOidc(on: boolean) { await setting("ZIFFR_SHOWCASE_OIDC", on ? "true" : "false"); },
    async setQuota(column: "max_workspaces_per_showcase" | "max_showcases", value: number) { await must(db().from("showcase_partners").update({ [column]: value }).eq("id", A.id)); },
    /** Sets (or, with null, removes) an Installation setting for a test; it is put back by `cleanup` when it was saved at the start. */
    async setSetting(name: string, value: string | null) { if (!(name in saved)) saved[name] = ((await db().from("installation_settings").select("value").eq("name", name).maybeSingle()).data?.value as string | undefined) ?? null; await setting(name, value); },
    /** Makes a key a pipeline key, as the CI exchange does. */
    async makeEphemeral(keyId: string) {
      // The database shape (showcase_keys_ephemeral_shape) wants a Trust, one Showcase and build only; the Trust cascades away with the Partner.
      const showcase = (await must(db().from("showcases").select("id").eq("partner_id", A.id).limit(1).single())) as { id: string };
      const trust = (await must(db().from("showcase_trusts").insert({ partner_id: A.id, showcase_id: showcase.id, repository: "fixture/repo", repository_id: 1, github_account_id: 1, refs: ["refs/heads/main"], workflow: ".github/workflows/ci.yml@refs/heads/main" }).select("id").single())) as { id: string };
      await must(db().from("showcase_keys").update({ kind: "ephemeral", trust_id: trust.id, showcase_id: showcase.id, scopes: ["showcase:build"], expires_at: new Date(Date.now() + 30 * 60_000).toISOString() }).eq("id", keyId));
    },
    /** The subjects of the audit lines of the skill route that name one of these key prefixes. */
    async skillAuditFor(prefixes: string[]) { return ((await db().from("installation_audit_events").select("subject").eq("kind", "showcase.skill_read")).data ?? []).map((e) => e.subject as string).filter((x) => prefixes.some((p) => x.includes(`/${p} `))); },
    /** How many stored files the Installation holds. */
    async storedFiles() { return ((await db().from("showcase_bundles").select("digest")).data ?? []).length; },
    async cleanup() {
      await db().from("showcase_keys").delete().in("person_id", people);
      await db().from("showcase_key_failures").delete().gte("id", 0);
      const { data: ps } = await db().from("showcase_partners").select("id").like("slug", `%${tag}`);
      for (const p of ps ?? []) await db().from("showcases").delete().eq("partner_id", p.id);
      await db().from("showcase_partners").delete().like("slug", `%${tag}`);
      await db().from("installation_admins").delete().eq("person_id", staff);
      await db().from("profiles").delete().in("id", people);
      for (const [n, v] of Object.entries(saved)) await setting(n, v);
    },
  };
}
