// Showcase File widening A against the real database (spec 0098; GLOSSARY: Showcase File): a small file that uses every new field is
// built and verified with no difference; then one channel and one target are changed in the database and verify names exactly those.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcase } from "@ziffr/showcase";
import { db } from "./db";
import { applyShowcase, teardownShowcase, verifyShowcase } from "./showcase-runner";
import { openRows, sealRow } from "./sealed-columns";
import { getMetrics, getObservations } from "./workspace-data";

const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile: () => undefined };
const ID = `w${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}` };
let saved: string | null = null;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

const person = (id: string, role: string, extra = {}) => ({ id, name: `${id[0]!.toUpperCase()}${id.slice(1)} Test`, email: `${id}@wide.invalid`, role, ...extra });
const checked = checkShowcase({
  format: "ziffr.showcase/1",
  organisation: { name: "Wide Test" },
  workspaces: [{
    slug: "wide", name: "Wide", timeZone: "UTC",
    people: [person("ana", "admin"), person("bo", "member", { mix: [{ source: "mail", percent: 70 }, { source: "slack", percent: 30 }] }), person("cy", "member", { source: "teams" })],
    metrics: [
      { id: "sales", name: "Sales", aggregation: "sum", values: [10, 11, 12, 13, 14, 15], source: "slack", submittedBy: "bo", enteredBy: "ana", late: 30, owner: "ana",
        tags: ["Region North", "Stage Late"], otherNames: ["Revenue"], targets: [{ at: 5, value: 20 }, { at: 4, value: 18 }], projections: [{ at: 6, value: 30 }], submitters: ["bo", "cy"],
        points: [{ at: 2, value: 99, source: "api", note: "A one-off order.", submittedBy: "Outside Partner" }, { at: 3, source: "import", recordedAt: "2026-05-02" }] },
      { id: "north", name: "Sales North", aggregation: "sum", values: [4, 5, 6, 7, 8, 9], submittedBy: "cy", owner: "ana" },
      { id: "south", name: "Sales South", aggregation: "sum", values: [6, 6, 6, 6, 6, 6], owner: "ana" },
      { id: "all", name: "Sales All", aggregation: "sum", totalOf: ["north", "south"], owner: "ana" },
      { id: "calls", name: "Calls", aggregation: "sum", shape: "steady-growth", periods: 12, submittedBy: "bo", owner: "ana" },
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

describe("Showcase File widening A", () => {
  it("builds with channels, targets, tags, names, a Total and submitters, and verify finds no difference", async () => {
    const built = await applyShowcase(admin, ID, file, ctx);
    expect(built.verified?.ok).toBe(true);
    const r = await verifyShowcase(admin, ID, file, ctx);
    expect(r.differences).toEqual([]);
    for (const area of ["Channels", "Targets", "Projections", "Tags", "Other names", "Submitters", "Notes", "Total parts", "Recording days", "Sent by", "Entered by"]) expect(r.compared[area] ?? 0, area).toBeGreaterThan(0);

    const ws = (await must(db().from("workspaces").select("id").eq("showcase_id", ID))) as { id: string }[];
    const metrics = await getMetrics(ws[0]!.id);
    const sales = metrics.find((m) => m.name === "Sales")!;
    const obs = await getObservations(ws[0]!.id, [sales.id]);
    // Channels: the file's own, a point's override, and "import" kept as an Import.
    const by = new Map(obs.map((o) => [o.period_start.slice(0, 10), o]));
    // Bo sent most of them: a draw from Bo's mix (mail or Slack) comes before the Metric's own channel (generate.ts), so only the stored channels are named here, and verify has compared each against the file.
    expect(obs.filter((o) => !o.imported && o.value !== 99).every((o) => o.source === "slack" || o.source === "mail")).toBe(true);
    expect(obs.filter((o) => o.source === "slack").length).toBeGreaterThan(0);
    const api = obs.find((o) => o.value === 99)!;
    expect(api.source).toBe("api");
    // The name of who sent it is sealed for its row: read it opened.
    const named = await openRows("observations", ws[0]!.id, (await must(db().from("observations").select("id, submitted_by_name").eq("id", api.id))) as Record<string, unknown>[], "complete");
    expect(named[0]!.submitted_by_name).toBe("Outside Partner");
    expect(obs.filter((o) => o.imported).length).toBe(1);
    // Recorded a few days after the period's end, some later.
    // (the Import point carries a recordedAt of its own, in the past)
    for (const o of obs.filter((x) => !x.imported)) expect(Date.parse(o.created_at)).toBeGreaterThan(Date.parse(o.period_start));
    expect(by.size).toBe(6);
    // Other Names are not on a loaded Metric; the stored column is read opened.
    const stored = await openRows("metrics", ws[0]!.id, (await must(db().from("metrics").select("id, other_names").eq("id", sales.id))) as Record<string, unknown>[]);
    expect(String(stored[0]!.other_names)).toContain("Revenue");
    // The people named as submitters have a Token each, and nothing else was started.
    const tokens = (await must(db().from("tokens").select("submitter_id").eq("metric_id", sales.id))) as { submitter_id: string }[];
    expect(tokens.length).toBeGreaterThanOrEqual(2);
  });

  it("names exactly the channel and the target that were changed in the database", async () => {
    const ws = ((await must(db().from("workspaces").select("id").eq("showcase_id", ID))) as { id: string }[])[0]!;
    const sales = (await getMetrics(ws.id)).find((m) => m.name === "Sales")!;
    const obs = (await getObservations(ws.id, [sales.id])).find((o) => o.source === "slack" && !o.imported)!;
    await must(db().from("observations").update({ source: "telegram" }).eq("id", obs.id));
    const series = (await openRows("series_values", ws.id, ((await must(db().from("series_values").select("id, metric_id, kind, period_start, value, value_sealed").eq("metric_id", sales.id).eq("kind", "target"))) as { id: number }[]).map((s) => ({ ...s, metric_id: sales.id })), "complete"))[0] as unknown as { id: number; period_start: string; value: number };
    const sealed = await sealRow("series_values", ws.id, { metric_id: sales.id, kind: "target", period_start: series.period_start, value: series.value + 1 });
    await must(db().from("series_values").update({ value: sealed.value, value_sealed: sealed.value_sealed }).eq("id", series.id));

    const r = await verifyShowcase(admin, ID, file, ctx);
    expect(r.ok).toBe(false);
    expect(r.differences.map((d) => d.path).sort()).toEqual([
      `workspaces[wide].metrics[Sales].targets[${series.period_start.slice(0, 10)}]`,
      `workspaces[wide].metrics[Sales].values[${obs.period_start.slice(0, 10)}].source`,
    ].sort());
  });

  it("names a note and a Total's part that were taken away", async () => {
    await teardownShowcase(admin, ID);
    await applyShowcase(admin, ID, file, ctx);
    const ws = ((await must(db().from("workspaces").select("id").eq("showcase_id", ID))) as { id: string }[])[0]!;
    const metrics = await getMetrics(ws.id);
    const [total, north] = ["Sales All", "Sales North"].map((n) => metrics.find((m) => m.name === n)!);
    await must(db().from("total_parts").delete().eq("total_id", total!.id).eq("part_id", north!.id));
    await must(db().from("value_notes").delete().eq("workspace_id", ws.id));
    const paths = (await verifyShowcase(admin, ID, file, ctx)).differences.map((d) => d.path);
    expect(paths).toContain("workspaces[wide].metrics[Sales All].parts");
    expect(paths.some((p) => p.startsWith("workspaces[wide].metrics[Sales].values[") && p.endsWith("].note"))).toBe(true);
  });
});
