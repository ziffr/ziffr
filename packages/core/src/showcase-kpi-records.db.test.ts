// Proposed against built against the database (GLOSSARY: Showcase KPI Record): a build records only for a Partner that records,
// a rebuild replaces the rows, and deleting the Showcase's record removes them.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcase } from "@ziffr/showcase";
import { db } from "./db";
import { applyShowcase, teardownShowcase } from "./showcase-runner";
import { recordShowcaseKpis } from "./showcase-kpi-records";

const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile: () => undefined };
const tag = randomUUID().replace(/-/g, "").slice(0, 8);
const slug = `k${tag}`;
const ID = `${slug}-one`;
const admin = { personId: `t-${randomUUID()}` };
let saved: string | null = null;
let partner = "";
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const rows = async () => (await must(db().from("showcase_kpi_records").select("outcome, built_name, showcases!inner(showcase_id)").eq("showcases.showcase_id", ID))) as { outcome: string; built_name: string | null }[];
const recording = (on: boolean) => must(db().from("showcase_partners").update({ record_kpis: on }).eq("id", partner));

const checked = checkShowcase({
  format: "ziffr.showcase/1",
  organisation: { name: "Kpi Test" },
  proposal: { industry: "other", useType: "project", kpis: [{ n: 1, name: "Signups", unit: "number", polarity: "higher" }] },
  workspaces: [{ slug: "one", name: "One", timeZone: "UTC", people: [{ id: "ana", name: "Ana Test", email: "ana@kpi.invalid", role: "admin" }], metrics: [{ id: "s", name: "Signups", proposed: 1, values: [1, 2, 3, 4, 5, 6], owner: "ana" }] }],
});
if (!checked.ok) throw new Error(JSON.stringify(checked.mistakes));
const file = checked.expanded!;

beforeAll(async () => {
  saved = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASES").maybeSingle()).data?.value as string | undefined) ?? null;
  await must(db().from("profiles").insert({ id: admin.personId, name: "Kpi admin", role: "", color: "#000" }));
  await must(db().from("installation_admins").insert({ person_id: admin.personId }));
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: "true" }));
  partner = ((await must(db().from("showcase_partners").insert({ slug, name: "Kpi Partner" }).select("id").single())) as { id: string }).id;
  await must(db().from("showcases").insert({ partner_id: partner, name: "one" }));
});
afterAll(async () => {
  await teardownShowcase(admin, ID).catch(() => undefined);
  await db().from("showcases").delete().eq("partner_id", partner);
  await db().from("showcase_partners").delete().eq("id", partner);
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().eq("id", admin.personId);
  if (saved === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASES");
  else await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: saved });
});

describe("Showcase KPI Records", () => {
  it("records nothing for a Partner until switched on, then one set per Showcase however often it is built", async () => {
    await applyShowcase(admin, ID, file, ctx);
    expect(await rows()).toEqual([]);
    await recording(true);
    await applyShowcase(admin, ID, file, ctx);
    await applyShowcase(admin, ID, file, ctx);
    expect((await rows()).map((r) => [r.outcome, r.built_name])).toEqual([["kept", "Signups"]]);
  });
  it("is refused to a person who is no Installation Admin", async () => {
    await expect(recordShowcaseKpis({ personId: `t-${randomUUID()}` }, ID, file)).rejects.toThrow();
  });
  it("goes with the Showcase's record", async () => {
    const { id } = (await must(db().from("showcases").select("id").eq("partner_id", partner).single())) as { id: string };
    const held = async () => ((await must(db().from("showcase_kpi_records").select("id").eq("showcase_uuid", id))) as unknown[]).length;
    expect(await held()).toBe(1);
    await teardownShowcase(admin, ID);
    await must(db().from("showcases").delete().eq("id", id));
    expect(await held()).toBe(0);
  });
});
