// Allowed ranges in a Showcase File (spec 0098, spec 0107; GLOSSARY: Allowed range, Showcase File): a file that states ranges builds
// Metrics that hold them, a Total's range and one its own Targets lie outside of are left out and reported, and verify compares a range
// only where the file states it and keeps the ones the build left out out of the comparison.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcase } from "@ziffr/showcase";
import { db } from "./db";
import { applyShowcase, teardownShowcase, verifyShowcase } from "./showcase-runner";
import { getMetrics } from "./workspace-data";

const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile: () => undefined };
const ID = `w${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}` };
let saved: string | null = null;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

const checked = checkShowcase({
  format: "ziffr.showcase/1",
  organisation: { name: "Range Test" },
  workspaces: [{
    slug: "ranged", name: "Ranged", timeZone: "UTC",
    people: [{ id: "ana", name: "Ana Test", email: "ana@ranged.invalid", role: "admin" }],
    metrics: [
      { id: "share", name: "Share", unit: "percent", values: [40, 45, 50, 55, 60, 65], allowedMin: 0, allowedMax: 100, owner: "ana" },
      { id: "floor", name: "Floor only", aggregation: "sum", values: [4, 5, 6, 7, 8, 9], allowedMin: 0, owner: "ana" },
      { id: "plain", name: "Plain", aggregation: "sum", values: [1, 2, 3, 4, 5, 6], owner: "ana" },
      // Its own Target lies above the highest allowed: the range is left out.
      { id: "tight", name: "Tight", values: [10, 11, 12, 13, 14, 15], targets: [{ at: 5, value: 50 }], allowedMax: 40, owner: "ana" },
      { id: "north", name: "North", aggregation: "sum", values: [4, 5, 6, 7, 8, 9], owner: "ana" },
      { id: "south", name: "South", aggregation: "sum", values: [6, 6, 6, 6, 6, 6], owner: "ana" },
      // A Total takes no range.
      { id: "all", name: "All", aggregation: "sum", totalOf: ["north", "south"], allowedMin: 0, owner: "ana" },
    ],
  }],
});
if (!checked.ok) throw new Error(JSON.stringify(checked.mistakes));
const file = checked.expanded!;

beforeAll(async () => {
  saved = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASES").maybeSingle()).data?.value as string | undefined) ?? null;
  await must(db().from("profiles").insert({ id: admin.personId, name: "Runner admin", role: "", color: "#000" }));
  await must(db().from("installation_admins").insert({ person_id: admin.personId }));
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: "true" }));
});
afterAll(async () => {
  await teardownShowcase(admin, ID).catch(() => undefined);
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().eq("id", admin.personId);
  if (saved === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASES");
  else await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: saved });
});

describe("allowed ranges in a Showcase File", () => {
  it("builds Metrics with their range, leaves out a Total's and one its Targets lie outside of, and says so", async () => {
    const built = await applyShowcase(admin, ID, file, ctx);
    expect(built.verified?.ok).toBe(true);
    expect(built.todo.some((t) => /2 allowed ranges were left off/.test(t))).toBe(true);

    const ws = (await must(db().from("workspaces").select("id").eq("showcase_id", ID))) as { id: string }[];
    const metrics = await getMetrics(ws[0]!.id);
    const range = (name: string) => { const m = metrics.find((x) => x.name === name)!; return [m.allowed_min ?? null, m.allowed_max ?? null]; };
    expect(range("Share")).toEqual([0, 100]);
    expect(range("Floor only")).toEqual([0, null]);
    // A file without a range for a Metric leaves it with none (an older file builds as before).
    expect(range("Plain")).toEqual([null, null]);
    expect(range("Tight")).toEqual([null, null]);
    expect(range("All")).toEqual([null, null]);

    const r = await verifyShowcase(admin, ID, file, ctx);
    expect(r.differences).toEqual([]);
    expect(r.compared["Ranges"] ?? 0).toBeGreaterThan(0);
  });

  it("finds a range changed in the database", async () => {
    const ws = (await must(db().from("workspaces").select("id").eq("showcase_id", ID))) as { id: string }[];
    const share = (await getMetrics(ws[0]!.id)).find((m) => m.name === "Share")!;
    await must(db().from("metrics").update({ allowed_max: 90, allowed_max_sealed: null }).eq("id", share.id).select("id"));
    const r = await verifyShowcase(admin, ID, file, ctx);
    expect(r.differences.some((d) => /allowedMax|Ranges/i.test(JSON.stringify(d)))).toBe(true);
  });
});
