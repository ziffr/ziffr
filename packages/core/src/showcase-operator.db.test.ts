// The operator's command for Partners and Keys against the real database (spec 0101 ticket 13, first part): only the operator made by
// showcaseOperator() works, a Partner and its first Admin are made without a sign-in, a key is made through the person's own gate,
// a stranger gets none, revoking works and every call is audited without a secret.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { authenticateShowcaseKey } from "./showcase-keys";
import {
  operatorListKeys, operatorListPartners, operatorMakeKey, operatorMakePartner, operatorRevokeKey, operatorSetKpiRecording, operatorSuspendPartner, showcaseOperator,
} from "./showcase-operator";

const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const setting = async (name: string, value: string | null) => {
  if (value === null) await db().from("installation_settings").delete().eq("name", name);
  else await must(db().from("installation_settings").upsert({ name, value }));
};
const tag = randomUUID().replace(/-/g, "").slice(0, 6);
const ann = `ann-${tag}@example.test`;
const stranger = `eve-${tag}@example.test`;
const saved: Record<string, string | null> = {};
const op = showcaseOperator();

beforeAll(async () => {
  for (const n of ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS"]) saved[n] = ((await db().from("installation_settings").select("value").eq("name", n).maybeSingle()).data?.value as string | undefined) ?? null;
  await setting("ZIFFR_SHOWCASES", "true");
  await setting("ZIFFR_SHOWCASE_PARTNERS", "true");
});
afterAll(async () => {
  const { data: people } = await db().from("profiles").select("id").like("email", `%-${tag}@example.test`);
  const ids = (people ?? []).map((p) => p.id as string);
  await db().from("showcase_keys").delete().in("person_id", ids);
  await db().from("showcase_partner_people").delete().in("person_id", ids);
  await db().from("showcase_partners").delete().like("slug", `%${tag}`);
  await db().from("profiles").delete().in("id", ids);
  for (const [n, v] of Object.entries(saved)) await setting(n, v);
});

describe("the operator's Partners and Keys", () => {
  it("is refused for anything that is not the operator made here, and where Showcases are off", async () => {
    await expect(operatorListPartners({ operator: true } as never)).rejects.toThrow(/operator/);
    await setting("ZIFFR_SHOWCASES", "false");
    await expect(operatorListPartners(op)).rejects.toThrow(/switched off/);
    await setting("ZIFFR_SHOWCASES", "true");
  });

  it("makes a Partner with its first Admin (a person with no sign-in) and lists it", async () => {
    const p = await operatorMakePartner(op, { slug: `f${tag}`, name: "Firm", adminAddress: ` ${ann.toUpperCase()} ` });
    expect(p).toMatchObject({ slug: `f${tag}`, status: "active", maxShowcases: 10 });
    const person = (await must(db().from("profiles").select("id, auth_user_id, email").eq("email", ann).single()))!;
    expect(person.auth_user_id).toBeNull();
    const held = await must(db().from("showcase_partner_people").select("role").eq("partner_id", p.id).eq("person_id", person.id));
    expect(held).toEqual([{ role: "admin" }]);
    expect((await operatorListPartners(op)).some((x) => x.slug === `f${tag}`)).toBe(true);
    const records = async () => (await db().from("showcase_partners").select("record_kpis").eq("slug", `f${tag}`).single()).data?.record_kpis;
    expect(await records()).toBe(false);
    await operatorSetKpiRecording(op, `f${tag}`, true);
    expect(await records()).toBe(true);
    await expect(operatorMakePartner(op, { slug: `f${tag}`, name: "Again" })).rejects.toThrow(/slug/);
    await expect(operatorMakePartner(op, { slug: `g${tag}`, name: "Bad", adminAddress: "not an address" })).rejects.toThrow(/email/);
  });

  it("makes a key once for the Admin, which works and is listed without its secret, then revokes it", async () => {
    const key = await operatorMakeKey(op, { partner: `f${tag}`, personAddress: ann, name: "laptop" });
    expect(key.secret).toMatch(/^zsk_[0-9a-f]{12}_/);
    expect(await authenticateShowcaseKey(key.secret, { address: "192.0.2.1" })).toMatchObject({ partnerSlug: `f${tag}` });
    const listed = await operatorListKeys(op, `f${tag}`);
    expect(JSON.stringify(listed)).not.toContain(key.secret);
    expect(listed.map((k) => k.prefix)).toContain(key.prefix);
    await operatorRevokeKey(op, key.prefix);
    expect(await authenticateShowcaseKey(key.secret, { address: "192.0.2.1" })).toBeNull();
    await expect(operatorRevokeKey(op, "nope")).rejects.toThrow(/No such key/);
  });

  it("makes no key for a person with no role in the Partner, nor for an unknown address", async () => {
    await must(db().from("profiles").insert({ id: randomUUID(), name: "Eve", role: "", color: "#000", email: stranger }));
    await expect(operatorMakeKey(op, { partner: `f${tag}`, personAddress: stranger, name: "x" })).rejects.toThrow(/no access/);
    await expect(operatorMakeKey(op, { partner: `f${tag}`, personAddress: `nobody-${tag}@example.test`, name: "x" })).rejects.toThrow(/No person/);
    await expect(operatorMakeKey(op, { partner: "nosuch", personAddress: ann, name: "x" })).rejects.toThrow(/No such Partner/);
  });

  it("suspends a Partner, whose keys then stop, and audits every call without a secret", async () => {
    const key = await operatorMakeKey(op, { partner: `f${tag}`, personAddress: ann, name: "second", scopes: ["showcase:read"], expiresInDays: 5 });
    await operatorSuspendPartner(op, `f${tag}`, true);
    expect(await authenticateShowcaseKey(key.secret, { address: "192.0.2.2" })).toBeNull();
    await operatorSuspendPartner(op, `f${tag}`, false);
    const events = (await must(db().from("installation_audit_events").select("kind, subject, actor_name, actor_id").like("subject", `%${tag}%`)))!;
    const kinds = events.map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(["showcase.partner_made", "showcase.operator_key_made", "showcase.partner_suspended", "showcase.partner_restored", "showcase.key_revoked"]));
    expect(JSON.stringify(events)).not.toContain("zsk_" + key.prefix + "_");
    expect(events.filter((e) => e.kind.startsWith("showcase.partner")).every((e) => e.actor_id === null && e.actor_name === "Showcase operator")).toBe(true);
  });
});
