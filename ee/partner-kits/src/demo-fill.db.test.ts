// Demo Data (spec 0005 of Partner Kits, T5): only the Owner with the Partner Edition fills it, never beside real values,
// everything is marked as made up, what a person changed stays, and removing takes out the rest.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@ziffr/core/db";
import { setCloudFeatureOrganisation } from "@ziffr/core/feature-access";
import { holdsDemoData, removeDemoData } from "@ziffr/core/kit-demo-data";
import { createMetric } from "@ziffr/core/metrics";
import { hostedInstallation, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { fillDemoData } from "./demo-fill";

const stop = vi.hoisted(() => ({ targets: false }));
vi.mock("@ziffr/core/metrics", async (original) => {
  const real = await original<typeof import("@ziffr/core/metrics")>();
  return { ...real, sealedSeriesSaves: (...args: Parameters<typeof real.sealedSeriesSaves>) => { if (stop.targets) throw new Error("stopped"); return real.sealedSeriesSaves(...args); } };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { stop.targets = false; delete process.env.ZIFFR_CLOUD_KEY; for (const c of cleanups.splice(0).reverse()) await c(); });
const quiet = { recordCreated: async () => {}, promptSubmitter: async () => {} };
const file = JSON.stringify({ format: "ziffr.demo/1", metrics: [{ id: "visitors", periods: 6, level: 100, targets: [{ at: 5, value: 120 }], points: [{ at: 4, value: 90, note: "A trade fair." }] }, { id: "nowhere" }] });

describe("demo data", () => {
  it("is filled and removed by the Owner, marked, and never goes beside real values", async () => {
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    cleanups.push(await hostedInstallation());
    const w = await workspace("Kit demo"); cleanups.push(w.cleanup);
    const owner = w.actor(await w.person("owner"));
    const admin = w.actor(await w.person("admin"), "admin");
    const metric = await createMetric(owner, { name: "Visitors" }, quiet);
    const marked = async (table: "observations" | "series_values" | "actions", madeUp = true) => (await db().from(table).select("id").eq("workspace_id", w.id).eq("made_up", madeUp).throwOnError()).data!;

    await expect(fillDemoData(owner, file)).rejects.toThrow();
    const overrides = ["kit_tools", "partner_edition"].map((key) => ({ key, value: true, reason: "test", endsAt: null }));
    await setCloudFeatureOrganisation({ cloud: true } as never, await organisationIdOf(w.id), { size: null, overrides });
    await expect(fillDemoData(admin, file)).rejects.toThrow(/Owner/);
    await expect(fillDemoData(owner, "{}")).rejects.toThrow(/demo\.json/);

    // A fill that stops half way has written values, so it is in the audit log too.
    stop.targets = true;
    await expect(fillDemoData(owner, file)).rejects.toThrow("stopped");
    stop.targets = false;
    expect((await db().from("audit_events").select("kind").eq("workspace_id", w.id).eq("kind", "workspace.demo_data_filled").throwOnError()).data).toHaveLength(1);
    await removeDemoData(owner);

    expect(await fillDemoData(owner, file)).toEqual({ metrics: 1, values: 6, targets: 1, comments: 1, missing: ["nowhere"] });
    expect(await marked("observations")).toHaveLength(6);
    expect(await marked("series_values")).toHaveLength(1);
    expect(await marked("actions")).toHaveLength(1);
    expect(await holdsDemoData(owner)).toBe(true);
    // A second fill adds nothing and replaces nothing.
    expect(await fillDemoData(owner, file)).toMatchObject({ values: 0, targets: 0, comments: 0 });

    // A value somebody changes is real: it survives the removal, and from then on nothing more is filled here.
    const [first] = await marked("observations");
    await db().from("observations").update({ value: 7, value_sealed: null }).eq("id", (first as { id: number }).id).throwOnError();
    await expect(fillDemoData(owner, file)).rejects.toThrow(/real values/);
    await expect(removeDemoData(admin)).rejects.toThrow(/Owner/);
    expect(await removeDemoData(owner)).toEqual({ values: 5, targets: 1, comments: 1 });
    expect(await marked("observations", false)).toHaveLength(1);
    expect(await holdsDemoData(owner)).toBe(false);
    expect(metric.id).toBeGreaterThan(0);
  });
});
