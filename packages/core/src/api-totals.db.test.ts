// Totals through the API (#3809): made and added to as the key's creator, the list naming only what they see.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, type KeyActor } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { MetricChangeRefused, setSeriesWithKey } from "./api-metrics";
import { changeTotalWithKey, createTotalWithKey, getTotalWithKey } from "./api-totals";
import { db } from "./db";
import { openTotal, totalOpening } from "./total-opening";
import { periodStart } from "./periods";
import { workspaceToday } from "./workspace-clock";
import { metricEffects, type MetricEffects } from "./metrics";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const fx = (): MetricEffects => ({ ...metricEffects, promptSubmitter: vi.fn(async () => {}) });
type Scopes = ("metrics:read" | "metrics:write" | "metrics:edit")[];
async function keyFor(w: Awaited<ReturnType<typeof ws>>, person: string, role: "member" | "guest" = "member", scopes: Scopes = ["metrics:read", "metrics:write", "metrics:edit"]) {
  const { secret } = await createAccessKey(w.actor(person, role), { name: "Setup script", scopes, expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
  return (await actorForKey(secret)) as KeyActor;
}

describe("Totals through the API", () => {
  it("makes a Total, adds to it once, and names only the parts the key's creator sees", async () => {
    const w = await ws(); const ben = await w.person("member"); const lena = await w.person("member");
    const key = await keyFor(w, ben);
    const a = await w.metric(ben, { name: "North", slug: "north" });
    await w.metric(ben, { name: "South", slug: "south" });
    await w.metric(lena, { name: "Secret", slug: "secret" });
    await expect(createTotalWithKey(key, { name: "All", parts: ["north", "secret"] }, fx())).rejects.toBeInstanceOf(MetricChangeRefused);
    const made = await createTotalWithKey(key, { name: "All", parts: ["north"] }, fx());
    expect(made.total).toMatchObject({ targets: "own", open: false });
    const change = { add: [{ metric: "south" }] };
    await changeTotalWithKey(key, made.slug, change);
    expect((await changeTotalWithKey(key, made.slug, change)).parts.map((p) => p.metric)).toEqual(["north", "south"]);
    await expect(changeTotalWithKey(key, made.slug, { add: [{ metric: "secret" }] })).rejects.toBeInstanceOf(MetricChangeRefused);
    await expect(changeTotalWithKey(key, made.slug, { add: [] })).rejects.toBeInstanceOf(MetricChangeRefused);
    // Someone who does not see the Total is told nothing of it.
    await expect(getTotalWithKey(await keyFor(w, lena), made.slug)).rejects.toBeInstanceOf(Forbidden);
    // A key that may only change is told nothing, and a Viewer changes nothing, also with nothing to add.
    await expect(changeTotalWithKey(await keyFor(w, ben, "member", ["metrics:edit"]), made.slug, change)).rejects.toBeInstanceOf(Forbidden);
    await share(w.actor(ben), "metric", a.id, lena, "viewer");
    const { data: row } = await db().from("metrics").select("id").eq("slug", made.slug).eq("workspace_id", w.id).single();
    await share(w.actor(ben), "metric", row!.id as number, lena, "viewer");
    await expect(changeTotalWithKey(await keyFor(w, lena), made.slug, change)).rejects.toBeInstanceOf(Forbidden);
    const { data } = await db().from("metrics").select("access_key_id").eq("slug", made.slug).eq("workspace_id", w.id).single();
    expect(data!.access_key_id).not.toBeNull();
    expect(a.slug).toBe("north");
  });
  it("keeps an assistant from switching to the parts' targets while the Total has its own", async () => {
    const w = await ws(); const ben = await w.person("member");
    const key = await keyFor(w, ben);
    await w.metric(ben, { name: "North", slug: "north" });
    const made = await createTotalWithKey(key, { name: "All", parts: ["north"], target_min: 5 }, fx());
    await expect(changeTotalWithKey(key, made.slug, { targets: "parts" }, { assistant: true })).rejects.toBeInstanceOf(MetricChangeRefused);
    expect((await getTotalWithKey(key, made.slug)).targets).toBe("own");
  });
  it("counts an added Metric from the current period unless the first value is asked for, and names the key", async () => {
    const w = await ws(); const ben = await w.person("member");
    const key = await keyFor(w, ben);
    for (const name of ["North", "South", "East"]) await w.metric(ben, { name, slug: name.toLowerCase() });
    const made = await createTotalWithKey(key, { name: "All", parts: ["north"] }, fx());
    const { parts } = await changeTotalWithKey(key, made.slug, { add: [{ metric: "south" }, { metric: "east", from: "first_value" }] });
    const { data: total } = await db().from("metrics").select("id, period").eq("slug", made.slug).eq("workspace_id", w.id).single();
    const current = periodStart(await workspaceToday(w.id), total!.period, 1);
    expect(parts.find((p) => p.metric === "south")!.from).toBe(current);
    expect(parts.find((p) => p.metric === "east")!.from).toBeNull();
    const { data: versions } = await db().from("versions").select("message").eq("object_type", "metric").eq("object_id", total!.id as number);
    expect(versions!.some((v) => String(v.message).includes("key “Setup script”"))).toBe(true);
  });
  it("checks every Metric before it adds any", async () => {
    const w = await ws(); const ben = await w.person("member"); const lena = await w.person("member");
    const key = await keyFor(w, ben);
    await w.metric(ben, { name: "North", slug: "north" });
    await w.metric(ben, { name: "South", slug: "south" });
    const theirs = await w.metric(lena, { name: "Theirs", slug: "theirs" });
    await share(w.actor(lena), "metric", theirs.id, ben, "viewer");
    const made = await createTotalWithKey(key, { name: "All", parts: ["north"] }, fx());
    await expect(changeTotalWithKey(key, made.slug, { add: [{ metric: "south" }, { metric: "theirs" }] })).rejects.toBeInstanceOf(MetricChangeRefused);
    await expect(changeTotalWithKey(key, made.slug, { add: [{ metric: "south", from: "someday" }] })).rejects.toBeInstanceOf(MetricChangeRefused);
    expect((await getTotalWithKey(key, made.slug)).parts.map((p) => p.metric)).toEqual(["north"]);
  });
  it("keeps an assistant from switching to the parts' targets while the Total has a Target Series", async () => {
    const w = await ws(); const ben = await w.person("member");
    const key = await keyFor(w, ben);
    await w.metric(ben, { name: "North", slug: "north" });
    const made = await createTotalWithKey(key, { name: "All", parts: ["north"] }, fx());
    const { data: total } = await db().from("metrics").select("period").eq("slug", made.slug).eq("workspace_id", w.id).single();
    await setSeriesWithKey(key, made.slug, "target", [{ period: periodStart(await workspaceToday(w.id), total!.period, 1), value: 5 }]);
    await expect(changeTotalWithKey(key, made.slug, { targets: "parts" }, { assistant: true })).rejects.toBeInstanceOf(MetricChangeRefused);
    expect((await getTotalWithKey(key, made.slug)).targets).toBe("own");
  });
  it("ends a part and takes one out, and changes no open Total", async () => {
    const w = await ws(); const ben = await w.person("member"); const lena = await w.person("member");
    const key = await keyFor(w, ben);
    for (const slug of ["north", "south", "east"]) await w.metric(ben, { name: slug, slug });
    const made = await createTotalWithKey(key, { name: "All", parts: ["north", "south"] }, fx());
    const today = await workspaceToday(w.id);
    await expect(changeTotalWithKey(key, made.slug, { end: [{ metric: "east", until: today }] })).rejects.toBeInstanceOf(MetricChangeRefused);
    await expect(changeTotalWithKey(key, made.slug, { end: [{ metric: "north", until: today }], remove: ["north"] })).rejects.toBeInstanceOf(MetricChangeRefused);
    const ended = await changeTotalWithKey(key, made.slug, { end: [{ metric: "north", until: today }], remove: ["south", "east"] }, { assistant: true });
    expect(ended.parts.map((p) => p.metric)).toEqual(["north"]);
    expect(ended.parts[0].until).not.toBeNull();
    expect((await changeTotalWithKey(key, made.slug, { end: [{ metric: "north", until: null }] })).parts[0].until).toBeNull();
    // Someone who only sees the Total takes nothing out.
    const { data: total } = await db().from("metrics").select("id").eq("slug", made.slug).eq("workspace_id", w.id).single();
    await share(w.actor(ben), "metric", total!.id as number, lena, "viewer");
    await expect(changeTotalWithKey(await keyFor(w, lena), made.slug, { remove: ["north"] })).rejects.toBeInstanceOf(Forbidden);
    await openTotal(w.actor(ben), total!.id as number, (await totalOpening(w.actor(ben), total!.id as number)).fingerprint);
    await expect(changeTotalWithKey(key, made.slug, { remove: ["north"] })).rejects.toBeInstanceOf(MetricChangeRefused);
    expect((await getTotalWithKey(key, made.slug)).open).toBe(true);
  });
});
