// The settings sent with a new Metric against the real database (GLOSSARY: Metric): set before the first Prompt, all or
// nothing, and only by the Metric's own Owner.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "./actor";
import { createDashboard } from "./dashboards";
import { db } from "./db";
import { createMetric } from "./metrics";
import { applyNewMetricSettings, parseNewMetricSettings, type NewMetricSettings } from "./new-metric-settings";
import { opened, workspace } from "./test/db-fixtures";
import { createTotal } from "./total-changes";

// Lets one test make every notice fail.
const notices = vi.hoisted(() => ({ broken: false }));
vi.mock("./deliveries", async (original) => {
  const real = await original<typeof import("./deliveries")>();
  return { ...real, deliverNotice: (...args: Parameters<typeof real.deliverNotice>) => (notices.broken ? Promise.reject(new Error("no notice")) : real.deliverNotice(...args)) };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { notices.broken = false; for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ed = await w.person("member");
  const prompted: (string | null)[] = [];
  const make = (name: string, settings: NewMetricSettings) => createMetric(w.actor(sara), { name, period: "month", submitters: [sara], settings }, {
    recordCreated: async () => undefined,
    // What is stored at the moment someone is asked: the settings must already be there.
    promptSubmitter: async () => { prompted.push((await db().from("metrics").select("accepts_future").eq("workspace_id", w.id).single()).data?.accepts_future ? "set" : null); return false as const; },
  });
  const rows = async () => opened("metrics", w.id, (await db().from("metrics").select("*").eq("workspace_id", w.id)).data ?? []);
  return { w, sara, ed, make, rows, prompted };
}

describe("settings sent with a new Metric", () => {
  it("are all applied before anyone is asked for a value", async () => {
    const { w, ed, make, rows, prompted } = await setup();
    const made = await make("Satisfaction", { targetValue: 80, allowedMin: 0, allowedMax: 100, acceptsFuture: true, tags: ["service"], people: [{ id: ed, role: "editor" }], targets: "2027-01 70", pin: true });
    const [m] = await rows();
    expect([m.target_min, m.target_max, m.allowed_min, m.allowed_max, m.accepts_future]).toEqual([80, 80, 0, 100, true]);
    expect(prompted).toEqual(["set"]);
    expect((await db().from("shares").select("user_id, role").eq("object_id", made.id).eq("workspace_id", w.id)).data).toEqual([{ user_id: ed, role: "editor" }]);
  });

  it("leave no Metric and ask nobody when one of them is refused", async () => {
    const { make, rows, prompted } = await setup();
    await expect(make("Wrong range", { tags: ["x"], allowedMin: 10, allowedMax: 1 })).rejects.toBeInstanceOf(Refused);
    await expect(make("Wrong line", { targets: "soon many" })).rejects.toBeInstanceOf(Refused);
    await expect(make("Delete unconfirmed", { retention: { keep_months: 36, then: "delete" } })).rejects.toBeInstanceOf(Refused);
    expect(await rows()).toEqual([]);
    expect(prompted).toEqual([]);
  });

  it("leave no Metric, Share, Alert or Offer when a dashboard comes with a refused owner, Alert or place", async () => {
    const { w, sara, ed, make, rows } = await setup();
    const dashboardId = await createDashboard(w.actor(sara), "Board");
    const shared = { dashboardId, people: [{ id: ed, role: "viewer" as const }] };
    const usual = { condition: { kind: "below" as const, value: "1" } };
    await expect(make("Bad owner", { ...shared, alert: usual, ownerId: "nobody" })).rejects.toBeInstanceOf(Refused);
    await expect(make("Bad alert", { ...shared, alert: { condition: { kind: "nope" } as never } })).rejects.toThrow();
    // Refused only when the widget is placed, after the Share and the Alert were written.
    await expect(make("Bad place", { ...shared, alert: usual, dashboardId: dashboardId + 100000 })).rejects.toThrow();
    expect(await rows()).toEqual([]);
    for (const t of ["shares", "alerts", "widgets"]) expect((await db().from(t).select("*").eq("workspace_id", w.id)).data, t).toEqual([]);
    expect((await db().from("offers").select("*").eq("source_workspace_id", w.id)).data).toEqual([]);
  });

  it("keep a handed-over Metric and what was set when its notice cannot be written", async () => {
    const { w, ed, make, rows } = await setup();
    notices.broken = true;
    const made = await make("Theirs", { ownerId: ed, people: [{ id: ed, role: "viewer" }], retention: { keep_months: 36, then: "delete" }, retentionTyped: "Theirs" });
    const [m] = await rows();
    expect([m.id, m.owner_id]).toEqual([made.id, ed]);
    expect(m.retention_pending).toBeTruthy();
    expect((await db().from("shares").select("role").eq("workspace_id", w.id).eq("object_id", made.id)).data).not.toEqual([]);
  });

  it("refuse a Group of another Workspace", async () => {
    const { ed, make, rows } = await setup();
    await expect(make("Wrong group", { ownerId: ed, groups: [{ id: 2147000000, role: "viewer" }] })).rejects.toBeInstanceOf(Refused);
    expect(await rows()).toEqual([]);
  });

  it("cover what the Rating and Total forms do not ask themselves", async () => {
    const { w, sara, make, rows } = await setup();
    const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
    await createMetric(w.actor(sara), { name: "Mood", kind: "rating", scalePreset: "1-5", submitters: [sara], settings: { calculationNote: "Asked on Friday", otherNames: ["Morale"], sources: ["web_form"], submissionRule: "reject", askNote: "never", hidden: true } } as never, effects);
    const part = await make("Ana", {});
    await createTotal(w.actor(sara), { name: "All", parts: [part.id], settings: { polarity: "lower", decimals: 3, attainmentMethod: "distance", hidden: true } }, effects);
    const by = new Map((await rows()).map((m) => [m.name, m]));
    const mood = by.get("Mood")!;
    expect([mood.calculation_note, mood.sources, mood.submission_rule, mood.ask_note, mood.hidden_from_lists]).toEqual(["Asked on Friday", ["web_form"], "reject", "never", true]);
    const all = by.get("All")!;
    expect([all.polarity, all.decimals, all.attainment_method, all.hidden_from_lists]).toEqual(["lower", 3, "distance", true]);
    await expect(make("Bad source", { sources: [] })).rejects.toThrow();
    expect((await rows()).map((m) => m.name)).not.toContain("Bad source");
  });

  it("are applied only by the Metric's Owner", async () => {
    const { w, ed, make, rows } = await setup();
    const made = await make("Mine", {});
    await expect(applyNewMetricSettings(w.actor(ed), made.id, { tags: ["x"] }, "1,234.5")).rejects.toBeInstanceOf(Forbidden);
    expect(await rows()).toHaveLength(1);
  });

  it("are refused when the browser sends another shape", () => {
    for (const bad of ["nope", "[]", '{"allowedMin":"1"}', '{"people":[{"id":"a","role":"owner"}]}', '{"groups":[{"id":"1","role":"viewer"}]}']) expect(() => parseNewMetricSettings(bad)).toThrow(Refused);
    expect(parseNewMetricSettings("")).toBeUndefined();
    expect(parseNewMetricSettings('{"allowedMin":1,"unknown":true}')).toEqual({ allowedMin: 1 });
  });
});
