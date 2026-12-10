// The Showcase Runner builds a dashboard of offered Metrics through the core's placing operation, after the Offers exist
// (spec 0100 ticket 11; GLOSSARY: Showcase, Offered Metric), and verify compares it item by item: which Metrics, which view, which
// dashboard. Against the real database.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcase } from "@ziffr/showcase";
import { db } from "./db";
import { applyShowcase, teardownShowcase, verifyShowcase } from "./showcase-runner";

const ID = `o${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}` };
let savedSetting: string | null = null;
let savedOffers: string | null = null;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const metric = (id: string) => ({ id, name: id.toUpperCase(), unit: "number", aggregation: "last", shape: "steady-growth", from: 10, to: 20 });
const person = (slug: string) => ({ id: "boss", name: "Boss", email: `boss@${slug}.invalid`, role: "owner" });
const parsed = checkShowcase({
  format: "ziffr.showcase/1",
  organisation: { name: "Offered widgets" },
  workspaces: [
    {
      slug: "hq", name: "HQ", acceptsOffers: true, people: [person("hq")], metrics: [metric("own")],
      dashboards: [{ name: "Plants", widgets: [{ metrics: ["alder/arr", "birch/arr"], view: "line" }, { metric: "alder/hc", view: "number" }, { metric: "own", view: "number" }] }],
    },
    { slug: "alder", name: "Alder", people: [person("alder")], metrics: [metric("arr"), metric("hc")], offers: [{ metrics: ["arr", "hc"], to: ["hq"] }] },
    { slug: "birch", name: "Birch", people: [person("birch")], metrics: [metric("arr")], offers: [{ metrics: ["arr"], to: ["hq"] }] },
  ],
});
const file = parsed.expanded!;
const ctx = { now: new Date("2026-12-10T10:00:00Z"), readFile: () => undefined };
const workspaceId = async (slug: string): Promise<string> => (await must(db().from("workspaces").select("id").eq("showcase_id", ID).eq("showcase_slug", slug).single()))!.id as string;
const widgetsOf = async (slug: string) => {
  const ws = await workspaceId(slug);
  const dashboard = await must(db().from("dashboards").select("id").eq("workspace_id", ws).eq("name", "Plants").single());
  return (await must(db().from("widgets").select("id, template, metric_ids, x, y, w, h").eq("dashboard_id", dashboard!.id as number).order("y").order("x"))) as { id: number; template: string; metric_ids: number[]; x: number; y: number; w: number; h: number }[];
};

beforeAll(async () => {
  expect(parsed.mistakes).toEqual([]);
  savedSetting = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASES").maybeSingle()).data?.value as string | undefined) ?? null;
  savedOffers = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_OFFERS").maybeSingle()).data?.value as string | undefined) ?? null;
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" })); // placing offered widgets is allowed only with Offers on
  await must(db().from("profiles").insert({ id: admin.personId, name: "Runner admin", role: "", color: "#000" }));
  await must(db().from("installation_admins").insert({ person_id: admin.personId }));
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: "true" }));
});
afterAll(async () => {
  await teardownShowcase(admin, ID).catch(() => undefined);
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().eq("id", admin.personId);
  if (savedOffers === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  else await db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: savedOffers });
  if (savedSetting === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASES");
  else await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: savedSetting });
});

describe("a Showcase dashboard of offered widgets", () => {
  it("is built after the Offers, holding the source Metrics, in the places the file lays out, and verifies", async () => {
    const report = await applyShowcase(admin, ID, file, ctx);
    expect(report.verified?.ok).toBe(true);
    const w = await widgetsOf("hq");
    expect(w.map((x) => x.template)).toEqual(["line", "number", "number"]);
    expect(w.map((x) => x.metric_ids.length)).toEqual([2, 1, 1]);
    // The widgets hold the SOURCE Workspace's Metric ids; the own Metric is the HQ's.
    const alder = await workspaceId("alder");
    const source = await must(db().from("metrics").select("id, name").eq("workspace_id", alder));
    expect((source as { id: number }[]).map((m) => m.id)).toContain(w[0]!.metric_ids[0]);
    expect(w.map((x) => [x.x, x.y, x.w])).toEqual([[0, 0, 12], [0, 6, 6], [6, 6, 6]]);
  });

  it("is built again to the same state, never twice", async () => {
    const report = await applyShowcase(admin, ID, file, ctx);
    expect(report.verified?.ok).toBe(true);
    expect(await widgetsOf("hq")).toHaveLength(3);
  });

  it("names an Offer taken away behind its back, and the next run puts it back", async () => {
    const alder = await workspaceId("alder");
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("source_workspace_id", alder).is("withdrawn_at", null));
    const verdict = await verifyShowcase(admin, ID, file, ctx);
    expect(verdict.ok).toBe(false);
    expect(JSON.stringify(verdict)).toMatch(/Offers/);
    const again = await applyShowcase(admin, ID, file, ctx);
    expect(again.verified?.ok).toBe(true);
    expect(await widgetsOf("hq")).toHaveLength(3);
  });

  it("names a widget taken off, and one that now draws another Metric", async () => {
    const w = await widgetsOf("hq");
    await must(db().from("widgets").delete().eq("id", w[1]!.id));
    const gone = await verifyShowcase(admin, ID, file, ctx);
    expect(gone.ok).toBe(false);
    expect(JSON.stringify(gone)).toMatch(/Widgets/);
    await applyShowcase(admin, ID, file, ctx);
    const after = await widgetsOf("hq");
    await must(db().from("widgets").update({ metric_ids: [after[1]!.metric_ids[0]! + 1000000] }).eq("id", after[1]!.id));
    const other = await verifyShowcase(admin, ID, file, ctx);
    expect(other.ok).toBe(false);
    expect(JSON.stringify(other)).toMatch(/metrics/);
  });
});
