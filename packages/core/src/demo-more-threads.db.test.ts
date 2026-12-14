// The demo has five more Threads (GLOSSARY: Thread, Correction) on Metrics that had none, made by demo_reset: 3 to 6 steps
// each, in the three statuses, with accepted and declined Corrections, none of it dated ahead of now.
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";

const SLUGS = ["monthly-recurring-revenue", "conversion-rate", "average-delivery-time", "inventory-value", "sick-days"];

beforeAll(async () => {
  const { error } = await db().rpc("demo_reset", { min_gap: "0 seconds" });
  expect(error).toBeNull();
}, 120_000);

describe("the demo's more Threads", () => {
  it("has a Thread on each of five Metrics, of 3 to 6 steps, in all three statuses", async () => {
    const metrics = (await db().from("metrics").select("id, slug").eq("workspace_id", DEMO_WORKSPACE_ID).in("slug", SLUGS).throwOnError()).data!;
    expect(metrics).toHaveLength(5);
    const actions = (await db().from("actions").select("id, status, metric_id").in("metric_id", metrics.map((m) => m.id)).throwOnError()).data!;
    expect(actions).toHaveLength(5);
    expect(new Set(actions.map((a) => a.status))).toEqual(new Set(["open", "answered", "closed"]));
    for (const a of actions) {
      const msgs = (await db().from("thread_messages").select("id").eq("action_id", a.id).throwOnError()).data!;
      expect(msgs.length + 1).toBeGreaterThanOrEqual(3);
      expect(msgs.length + 1).toBeLessThanOrEqual(6);
    }
  });

  it("has accepted and declined Corrections, and an accepted one changed its value", async () => {
    const ids = (await db().from("actions").select("id").eq("workspace_id", DEMO_WORKSPACE_ID).throwOnError()).data!.map((a) => a.id);
    const msgs = (await db().from("thread_messages").select("correction_status").in("action_id", ids).not("correction_status", "is", null).throwOnError()).data!;
    const statuses = msgs.map((m) => m.correction_status);
    expect(statuses).toEqual(expect.arrayContaining(["accepted", "declined"]));
    const mrr = (await db().from("metrics").select("id").eq("workspace_id", DEMO_WORKSPACE_ID).eq("slug", "monthly-recurring-revenue").single().throwOnError()).data!;
    const corrected = (await db().from("observations").select("value, original_value").eq("metric_id", mrr.id).not("original_value", "is", null).throwOnError()).data!;
    expect(corrected).toEqual([{ value: 43200, original_value: 38600 }]);
  });

  it("dates nothing ahead of now and values arrive by different channels", async () => {
    const ahead = (await db().from("thread_messages").select("id").eq("workspace_id", DEMO_WORKSPACE_ID).gt("created_at", new Date().toISOString()).throwOnError()).data!;
    expect(ahead).toEqual([]);
    const metrics = (await db().from("metrics").select("id").eq("workspace_id", DEMO_WORKSPACE_ID).in("slug", SLUGS).throwOnError()).data!;
    const obs = (await db().from("observations").select("source").in("metric_id", metrics.map((m) => m.id)).throwOnError()).data!;
    expect(new Set(obs.map((o) => o.source))).toEqual(new Set(["teams", "slack", "telegram", "mail", "web_form"]));
  });
});
