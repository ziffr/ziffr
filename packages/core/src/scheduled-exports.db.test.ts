// Scheduled Exports against the real database (spec 0132, ticket #3515; GLOSSARY: Scheduled Export): who may set them up, never an
// Access Key, the demo or a Practice Workspace, another Workspace, only Metrics every Member sees, the limit of 10 also at once,
// Tags that are merged or deleted, and the Audit Log.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { DemoReadOnly } from "./demo";
import { exportHostsProblem, exportNumber, exportNumberProblem, exportPrivateHosts, exportPushAllowed, EXPORT_KEEP_HOURS, EXPORT_MAX_MB } from "./scheduled-export-settings";
import { createScheduledExport, deleteScheduledExport, getScheduledExport, listScheduledExports, SCHEDULED_EXPORTS_PER_WORKSPACE, updateScheduledExport, type ScheduledExportInput } from "./scheduled-exports";
import { changeMetricTags, mergeTags } from "./tags";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";
import { must, offeredSetup } from "./test/offered-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
}, 120_000);

type W = Awaited<ReturnType<typeof workspace>>;
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const shared = await w.metric(owner);
  await forEveryone(w, shared.id);
  return { w, owner, a: w.actor(owner), shared };
}
async function forEveryone(w: W, metricId: number) {
  const group = (await must(db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).single()))!;
  await must(db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: metricId, group_id: group.id, role: "viewer" }));
}
/** A Tag of the Workspace, made by the core on a Metric of its own, so its name is stored as any Tag's. */
async function tag(w: W, owner: string, name: string) {
  const metric = await w.metric(owner);
  const ids = async () => (await must(db().from("tags").select("id").eq("workspace_id", w.id)))!.map((t) => t.id as string);
  const before = await ids();
  await changeMetricTags(w.actor(owner), metric.id, "add", [name]);
  return (await ids()).find((id) => !before.includes(id))!;
}
async function webhook(w: W, ownerId: string | null = null) {
  const id = randomUUID();
  await must(db().from("webhooks").insert({ id, workspace_id: w.id, name: `Hook ${id.slice(0, 4)}`, url: "x", secret: "x", events: [], owner_id: ownerId }));
  return id;
}
const input = (over: Partial<ScheduledExportInput> = {}): ScheduledExportInput => ({ name: "Warehouse", schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "Europe/Berlin", format: "csv", ...over });

describe("making, reading, changing and deleting", () => {
  it("lets an Owner and an Admin, keeps the choices and writes the Audit Log", async () => {
    const { w, owner, a, shared } = await setup();
    const admin = w.actor(await w.person("admin"), "admin");
    const t = await tag(w, owner, "Sales");
    const hook = await webhook(w);
    const { id } = await createScheduledExport(a, input({ name: "  Ware   house ", metricIds: [shared.id, shared.id], tagIds: [t], webhookId: hook }));
    expect(await getScheduledExport(admin, id)).toMatchObject({ name: "Ware house", metricIds: [shared.id], tagIds: [t], schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "Europe/Berlin", format: "csv", webhookId: hook, createdBy: a.personId });
    await updateScheduledExport(admin, id, { format: "json", webhookId: null, metricIds: [] });
    expect(await listScheduledExports(a)).toEqual([expect.objectContaining({ id, name: "Ware house", format: "json", webhookId: null, metricIds: [], tagIds: [t] })]);
    await deleteScheduledExport(admin, id);
    expect(await listScheduledExports(a)).toEqual([]);
    const log = await must(db().from("audit_events").select("kind").eq("workspace_id", w.id).eq("object_type", "scheduled_export").order("id"));
    expect(log!.map((e) => e.kind)).toEqual(["scheduled_export.created", "scheduled_export.changed", "scheduled_export.deleted"]);
  });

  it("refuses bad input", async () => {
    const { a, shared } = await setup();
    const ok = input({ metricIds: [shared.id] });
    for (const bad of [
      { name: " " }, { name: "x".repeat(81) }, { metricIds: [] }, { metricIds: ["1"] }, { metricIds: [1.5] }, { metricIds: Array.from({ length: 501 }, (_, i) => i + 1) },
      { tagIds: ["nope"] }, { schedule: { kind: "secondly" } }, { timeZone: "Mars/Olympus" }, { format: "xml" }, { webhookId: "nope" },
    ]) await expect(createScheduledExport(a, { ...ok, ...bad } as never), JSON.stringify(bad).slice(0, 80)).rejects.toBeInstanceOf(Forbidden);
    await expect(createScheduledExport(a, null as never)).rejects.toBeInstanceOf(Forbidden);
    await expect(getScheduledExport(a, "nope")).rejects.toThrow("That Scheduled Export was not found.");
    expect(await listScheduledExports(a)).toEqual([]);
  });
});

describe("who may not", () => {
  it("refuses a Member, a Guest and an Access Key on every operation", async () => {
    const { w, a, shared } = await setup();
    const { id } = await createScheduledExport(a, input({ metricIds: [shared.id] }));
    const member = w.actor(await w.person("member"), "member");
    const guest = w.actor(await w.person("guest"), "guest");
    const key = { ...a, key: { id: 1 } } as never;
    for (const who of [member, guest, key]) {
      await expect(createScheduledExport(who, input({ metricIds: [shared.id] }))).rejects.toBeInstanceOf(Forbidden);
      await expect(listScheduledExports(who)).rejects.toBeInstanceOf(Forbidden);
      await expect(getScheduledExport(who, id)).rejects.toBeInstanceOf(Forbidden);
      await expect(updateScheduledExport(who, id, { name: "Mine" })).rejects.toBeInstanceOf(Forbidden);
      await expect(deleteScheduledExport(who, id)).rejects.toBeInstanceOf(Forbidden);
    }
    expect(await listScheduledExports(a)).toHaveLength(1);
  });

  it("refuses the demo and a Practice Workspace", async () => {
    const demo = { personId: "u-anna", workspaceId: DEMO_WORKSPACE_ID, role: "owner" as const };
    await expect(createScheduledExport(demo, input({ metricIds: [1] }))).rejects.toBeInstanceOf(DemoReadOnly);
    await expect(listScheduledExports(demo)).rejects.toBeInstanceOf(DemoReadOnly);
    const w = await workspace("Practice", { practice: true }); cleanups.push(w.cleanup);
    const me = await w.person("owner", { id: w.practiceFor! });
    const metric = await w.metric(me);
    await forEveryone(w, metric.id);
    await expect(createScheduledExport(w.actor(me), input({ metricIds: [metric.id] }))).rejects.toThrow(/Nordwind Workspace/);
  });

  it("answers another Workspace's ids like missing ones", async () => {
    const mine = await setup();
    const other = await setup();
    const { id } = await createScheduledExport(other.a, input({ metricIds: [other.shared.id] }));
    await expect(getScheduledExport(mine.a, id)).rejects.toThrow("That Scheduled Export was not found.");
    await expect(updateScheduledExport(mine.a, id, { name: "Taken" })).rejects.toThrow("That Scheduled Export was not found.");
    await expect(deleteScheduledExport(mine.a, id)).rejects.toThrow("That Scheduled Export was not found.");
    expect(await listScheduledExports(mine.a)).toEqual([]);
    await expect(createScheduledExport(mine.a, input({ metricIds: [other.shared.id] }))).rejects.toThrow("A Metric was not found, or not every Member sees it.");
    await expect(createScheduledExport(mine.a, input({ tagIds: [await tag(other.w, other.owner, "Theirs")] }))).rejects.toThrow("That Tag was not found.");
    await expect(createScheduledExport(mine.a, input({ metricIds: [mine.shared.id], webhookId: await webhook(other.w) }))).rejects.toThrow("That Webhook was not found.");
    // A person's own Webhook is not the Workspace's.
    await expect(createScheduledExport(mine.a, input({ metricIds: [mine.shared.id], webhookId: await webhook(mine.w, mine.owner) }))).rejects.toThrow("That Webhook was not found.");
    expect((await listScheduledExports(other.a))[0].name).toBe("Warehouse");
  });
});

describe("only what every Member sees", () => {
  it("refuses a Metric that is not shared with everyone or is Archived, but keeps one chosen before", async () => {
    const { w, a, owner, shared } = await setup();
    const own = await w.metric(owner);
    await w.share(own.id, await w.person("member"));
    await expect(createScheduledExport(a, input({ metricIds: [shared.id, own.id] }))).rejects.toThrow("not every Member sees it");
    const { id } = await createScheduledExport(a, input({ metricIds: [shared.id] }));
    await expect(updateScheduledExport(a, id, { metricIds: [shared.id, own.id] })).rejects.toThrow("not every Member sees it");
    await w.patchMetric(shared.id, { archived_at: new Date().toISOString() });
    await updateScheduledExport(a, id, { name: "Still there" });
    expect((await getScheduledExport(a, id)).metricIds).toEqual([shared.id]);
    await expect(createScheduledExport(a, input({ metricIds: [shared.id] }))).rejects.toThrow("not every Member sees it");
  });

  it("takes an Offered Metric only where the Offer's Beyond members switch is on and Offers are on", async () => {
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
    const s = await offeredSetup(cleanups);
    const owner = s.actor(s.maker, "owner");
    const make = () => createScheduledExport(owner, input({ metricIds: [s.metric.id] }));
    await expect(make()).rejects.toThrow("not every Member sees it");
    const offer = await s.offer();
    await expect(make()).rejects.toThrow("not every Member sees it");
    await must(db().from("offers").update({ beyond_members: true }).eq("id", offer.id));
    const { id } = await make();
    expect((await getScheduledExport(owner, id)).metricIds).toEqual([s.metric.id]);
    await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    await expect(make()).rejects.toThrow("not every Member sees it");
  });
});

describe("the limit and Tags", () => {
  it(`holds at most ${SCHEDULED_EXPORTS_PER_WORKSPACE} also when made at once`, async () => {
    const { a, shared } = await setup();
    const all = await Promise.allSettled(Array.from({ length: SCHEDULED_EXPORTS_PER_WORKSPACE + 4 }, () => createScheduledExport(a, input({ metricIds: [shared.id] }))));
    expect(all.filter((r) => r.status === "fulfilled")).toHaveLength(SCHEDULED_EXPORTS_PER_WORKSPACE);
    for (const r of all) if (r.status === "rejected") expect(String(r.reason.message)).toContain("at most 10 Scheduled Exports");
    expect(await listScheduledExports(a)).toHaveLength(SCHEDULED_EXPORTS_PER_WORKSPACE);
  });

  it("follows a merged Tag and lets go of a deleted one", async () => {
    const { w, owner, a } = await setup();
    const from = await tag(w, owner, "Old");
    const into = await tag(w, owner, "New");
    const { id } = await createScheduledExport(a, input({ tagIds: [from] }));
    await mergeTags(a, from, into);
    expect((await getScheduledExport(a, id)).tagIds).toEqual([into]);
    await must(db().from("tags").delete().eq("id", into));
    expect((await getScheduledExport(a, id)).tagIds).toEqual([]);
  });
});

describe("the Installation Settings", () => {
  it("has safe defaults and ranges", () => {
    expect([exportNumber(EXPORT_KEEP_HOURS, {}), exportNumber(EXPORT_MAX_MB, {})]).toEqual([48, 50]);
    expect(exportNumber(EXPORT_KEEP_HOURS, { ZIFFR_EXPORT_KEEP_HOURS: "72" })).toBe(72);
    expect(exportNumber(EXPORT_MAX_MB, { ZIFFR_EXPORT_MAX_MB: "100000" })).toBe(50);
    expect(exportNumberProblem(EXPORT_KEEP_HOURS, "0")).toContain("1 to 720");
    expect([exportPushAllowed({}), exportPushAllowed({ ZIFFR_EXPORT_PUSH: "false" }), exportPushAllowed({ ZIFFR_EXPORT_PUSH: "no" })]).toEqual([true, false, false]);
    expect(exportPrivateHosts({ ZIFFR_EXPORT_PRIVATE_HOSTS: "MinIO.internal, *.lan, http://x, 10.0.0.5" })).toEqual(["minio.internal", "10.0.0.5"]);
    expect(exportHostsProblem("minio.internal:9000")).not.toBeNull();
    expect(exportHostsProblem("minio.internal, storage")).toBeNull();
  });
});
