// Home's Worth a look against the real database (spec 0080, ticket #1674; GLOSSARY: Alert, Target Range, Metric Owner): the
// missed targets of the person's own Metrics and their fired Alerts, each dismissable by that person alone; a Metric or
// Alert that is not theirs or not seen cannot be seen or dismissed; a new miss or firing shows again; limits; a Feed; the demo.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { createAlert } from "./alerts";
import { db } from "./db";
import { DemoReadOnly } from "./demo";
import { dismissWorth, worthALook } from "./home-worth-a-look";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
type W = Awaited<ReturnType<typeof ws>>;
const refusal = async (p: Promise<unknown>) => p.then(() => null, (e: Error) => e);

/** A Metric the person owns that missed its target of 100 with a value of 50. */
async function missed(w: W, owner: string, name = "Deals won", period = "2026-01-01") {
  const m = await w.metric(owner, { name, target_min: 100 });
  await w.value(m.id, period, 50, owner);
  return m;
}
const fire = async (alertId: number, at: string) => { await db().from("alerts").update({ state: "fired", fired_at: at, fired_period: "2026-01-01" }).eq("id", alertId); };
const keysOf = async (a: ReturnType<W["actor"]>) => (await worthALook(a)).items.map((i) => i.key);

describe("Home's Worth a look", () => {
  it("shows an owner a missed target of their Metric, with only what is drawn, and nothing for a target that was met", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await missed(w, sara);
    const met = await w.metric(sara, { name: "Met", target_min: 10 }); await w.value(met.id, "2026-01-01", 50, sara);
    const { items } = await worthALook(w.actor(sara));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "target", title: "Deals won", key: `t:${m.id}:2026-01-01`, look: `/metrics/${m.slug}` });
    expect(items[0].words).toContain("Missed its target");
    expect(Object.keys(items[0]).sort()).toEqual(["key", "kind", "look", "title", "words"]);
  });

  it("shows a fired Alert of the person's own and never another person's", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("member");
    const m = await w.metric(sara, { name: "Cash" }); await w.share(m.id, ann);
    const mine = await createAlert(w.actor(ann, "member"), { metricId: m.id, condition: { kind: "below", value: "10000" } });
    const hers = await createAlert(w.actor(sara), { metricId: m.id, condition: { kind: "below", value: "500" } });
    await fire(mine, "2026-02-01T10:00:00Z"); await fire(hers, "2026-02-01T11:00:00Z");
    const a = (await worthALook(w.actor(ann, "member"))).items;
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ kind: "alert", title: "Cash", key: `a:${mine}:${Date.parse("2026-02-01T10:00:00Z")}` });
    // Her Alert's threshold must not show. The key holds a timestamp that can contain "500", so look at the words, not the key.
    expect(a[0].words).not.toContain("500");
    // The key is a:<Alert id>:<timestamp>; the timestamp holds digits, so compare the id part, not a substring.
    expect(a[0].key.startsWith(`a:${hers}:`)).toBe(false);
    // Armed and paused Alerts are not shown.
    await db().from("alerts").update({ state: "armed" }).eq("id", mine);
    expect(await keysOf(w.actor(ann, "member"))).toEqual([]);
  });

  it("drops an Alert on a Metric the person no longer sees", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("member");
    const m = await w.metric(sara, { name: "Payroll" }); await w.share(m.id, ann);
    const id = await createAlert(w.actor(ann, "member"), { metricId: m.id, condition: { kind: "below", value: "1" } });
    await fire(id, "2026-02-01T10:00:00Z");
    expect(await keysOf(w.actor(ann, "member"))).toHaveLength(1);
    await w.unshare(m.id, ann);
    const after = await worthALook(w.actor(ann, "member"));
    expect(after.items).toEqual([]);
    expect(JSON.stringify(after)).not.toContain("Payroll");
  });

  it("shows only Metrics the person owns, not ones shared with them, and none of another Workspace", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("member");
    const theirs = await missed(w, sara, "Theirs"); await w.share(theirs.id, ann);
    expect(await keysOf(w.actor(ann, "member"))).toEqual([]);
    const other = await ws(); const bob = await other.person("owner");
    await missed(other, bob, "Elsewhere");
    expect(JSON.stringify(await worthALook(w.actor(sara)))).not.toContain("Elsewhere");
  });

  it("dismisses a missed target and a fired Alert for that person only, and a new miss or firing shows again", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("admin");
    const m = await missed(w, sara);
    await w.share(m.id, ann);
    const id = await createAlert(w.actor(sara), { metricId: m.id, condition: { kind: "below", value: "100" } });
    await fire(id, "2026-02-01T10:00:00Z");
    const s = w.actor(sara);
    const [first, second] = await keysOf(s);
    await dismissWorth(s, first); await dismissWorth(s, second);
    expect(await keysOf(s)).toEqual([]);
    // Dismissing twice is fine.
    await dismissWorth(s, first).catch(() => null);
    // A new firing and a new miss have other keys.
    await fire(id, "2026-03-01T10:00:00Z");
    await w.value(m.id, "2026-02-01", 40, sara);
    expect((await keysOf(s)).sort()).toEqual([`a:${id}:${Date.parse("2026-03-01T10:00:00Z")}`, `t:${m.id}:2026-02-01`].sort());
    // Another person's own list is untouched by Sara's dismissal.
    const own = await createAlert(w.actor(ann, "admin"), { metricId: m.id, condition: { kind: "below", value: "100" } });
    await fire(own, "2026-02-01T10:00:00Z");
    await dismissWorth(w.actor(ann, "admin"), `a:${own}:${Date.parse("2026-02-01T10:00:00Z")}`);
    expect((await db().from("worth_a_look_dismissed").select("person_id").eq("workspace_id", w.id).eq("person_id", sara)).data).toHaveLength(2);
  });

  it("refuses a key that is not on the person's own list, in the same words, and writes nothing", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("member");
    const m = await missed(w, sara, "Payroll");
    const id = await createAlert(w.actor(sara), { metricId: m.id, condition: { kind: "below", value: "100" } });
    await fire(id, "2026-02-01T10:00:00Z");
    const a = w.actor(ann, "member");
    const stranger = await refusal(dismissWorth(a, `t:${m.id}:2026-01-01`));
    const alien = await refusal(dismissWorth(a, `a:${id}:${Date.parse("2026-02-01T10:00:00Z")}`));
    const nothing = await refusal(dismissWorth(a, "t:999999999:2026-01-01"));
    expect(stranger?.message).toBe("That is not there any more.");
    expect(alien?.message).toBe(stranger?.message);
    expect(nothing?.message).toBe(stranger?.message);
    for (const bad of ["", "x", "t:1:2026-1-1", "a:1:-5", "t:1:2026-01-01;drop", "a".repeat(200), `t:${m.id}:2026-01-01 `]) expect((await refusal(dismissWorth(w.actor(sara), bad)))?.message).toBe("That is not there any more.");
    for (const bad of [null, undefined, 5, {}, ["t:1:2026-01-01"]]) expect(await refusal(dismissWorth(w.actor(sara), bad))).toBeInstanceOf(Error);
    expect((await db().from("worth_a_look_dismissed").select("key").eq("workspace_id", w.id)).data).toEqual([]);
  });

  it("refuses a Feed and an API key, and the demo", async () => {
    const w = await ws(); const sara = await w.person("owner");
    await missed(w, sara);
    expect(await refusal(worthALook({ ...w.actor(sara), feed: true } as never))).toBeInstanceOf(Forbidden);
    expect(await refusal(dismissWorth({ ...w.actor(sara), feed: true } as never, "t:1:2026-01-01"))).toBeInstanceOf(Forbidden);
    expect(await refusal(dismissWorth({ personId: sara, workspaceId: DEMO_WORKSPACE_ID, role: "owner" }, "t:1:2026-01-01"))).toBeInstanceOf(DemoReadOnly);
  });

  it("keeps at most one thousand a person, and a person's dismissals go when they leave", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("member");
    const m = await missed(w, sara);
    const rows = Array.from({ length: 1000 }, (_, i) => ({ workspace_id: w.id, person_id: sara, key: `a:1:${i + 1}`, metric_id: m.id }));
    expect((await db().from("worth_a_look_dismissed").insert(rows)).error).toBeNull();
    const over = await db().from("worth_a_look_dismissed").insert({ workspace_id: w.id, person_id: sara, key: "a:1:2000", metric_id: m.id });
    expect(over.error?.message).toContain("worth_a_look_cap");
    expect(await refusal(dismissWorth(w.actor(sara), `t:${m.id}:2026-01-01`))).toBeInstanceOf(Error);
    await db().from("worth_a_look_dismissed").insert({ workspace_id: w.id, person_id: ann, key: "a:1:1", metric_id: m.id });
    await w.dropMember(ann);
    expect((await db().from("worth_a_look_dismissed").select("key").eq("person_id", ann)).data).toEqual([]);
  });
});
