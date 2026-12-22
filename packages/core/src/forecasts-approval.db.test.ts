// A forecast held for Approval in the Approvals message and by Action link (ticket #3507; GLOSSARY: Forecast, Approval,
// Action link): listed and decided by reply like a value and left alone once replaced; like a value outside the Allowed
// range it gets no Action link.
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeActionLink, openActionLink } from "./action-links";
import { setAllowedRange } from "./allowed-range-set";
import { sendApprovalDigests, takeApprovalsReply } from "./approval-digest";
import { db } from "./db";
import { updateMetricDetails } from "./metrics";
import { actionThread } from "./page-data";
import { periodRecord } from "./period-record";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { recordOwnValue } from "./record-own-value";
import type { SubmissionEffects } from "./submissions";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const effects = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) as never });
const next = () => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", 1);
const ADDR = `198.51.100.7-${Date.now()}`;

/** Ann gives a forecast outside the Allowed range of Sara's Metric, which Sara is asked to approve. */
async function held() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ann = await w.person("member");
  const m = await w.metric(sara, { name: "Pipeline" });
  await w.token(m.id, ann); await w.share(m.id, ann);
  await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
  await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 100 });
  const record = (value: string) => recordOwnValue(w.actor(ann), m.id, { value, period: next() }, effects());
  await record("999");
  const rows = async () => (await db().from("forecasts").select("id, held, approved_by, approval_action_id").eq("metric_id", m.id).order("seq").throwOnError()).data ?? [];
  const task = async () => Number((await rows()).find((r) => r.approval_action_id !== null)!.approval_action_id);
  const message = async () => (await db().from("deliveries").select("id").eq("workspace_id", w.id).eq("recipient_id", sara).eq("kind", "approvals").throwOnError()).data?.[0];
  const reply = async (text: string) => takeApprovalsReply({ id: (await message())!.id, workspace_id: w.id, recipient_id: sara }, text, { source: "mail", answer: vi.fn(async () => {}) });
  return { w, sara, m, record, rows, task, message, reply };
}

describe("a held forecast", () => {
  it("is listed in the Approvals message and approved by reply", async () => {
    const { w, sara, rows, message, reply } = await held();
    await sendApprovalDigests(w.id, { queue: true });
    expect(await message()).toBeTruthy();
    expect(await reply("approve all")).toBe("recorded");
    expect(await rows()).toMatchObject([{ held: false, approved_by: sara }]);
  });

  it("that was replaced is not decided by an older message", async () => {
    const { w, record, rows, reply } = await held();
    await sendApprovalDigests(w.id, { queue: true });
    await record("888");
    expect(await reply("approve all")).toBe("refused");
    expect((await rows()).at(-1)).toMatchObject({ held: true, approved_by: null });
  });

  it("gets no Action link, like a value held outside the range: that Approval needs signing in", async () => {
    const { w, sara, task, rows } = await held();
    expect(await makeActionLink(w.id, await task(), sara)).toBeNull();
    expect((await db().from("action_links").select("id").eq("workspace_id", w.id).throwOnError()).data).toEqual([]);
    expect(await rows()).toMatchObject([{ held: true, approved_by: null }]);
  });

  it("does not open by a link row that names its task", async () => {
    const { w, sara, task } = await held();
    const code = "f".repeat(43);
    await db().from("action_links").insert({ workspace_id: w.id, person_id: sara, action_id: await task(), purpose: "approval", step: null, code_hash: createHash("sha256").update(code).digest("hex"), code_prefix: "test0000", expires_at: new Date(Date.now() + 3_600_000).toISOString(), created_by: sara }).throwOnError();
    expect(await openActionLink(code, ADDR)).toEqual({ status: "gone" });
  });

  it("keeps its Correction from a Guest, also once the period has its value", async () => {
    const { w, sara, m, task } = await held();
    const guest = await w.person("guest");
    await w.share(m.id, guest);
    const id = await task();
    await db().from("thread_messages").insert({ workspace_id: w.id, action_id: id, author_id: sara, body: "Should it not be this?", correction_value: 4321, correction_status: "proposed" }).throwOnError();
    await db().from("actions").update({ asker_id: guest }).eq("id", id).throwOnError();
    await w.value(m.id, next(), 50, sara);
    const as = w.actor(guest, "guest");
    const seen = JSON.stringify([await actionThread(as, id), await periodRecord(as, "pipeline", next())]);
    expect(seen).toContain("Should it not be this?");
    expect(seen).not.toContain("4321");
    expect(JSON.stringify(await actionThread(w.actor(sara), id))).toContain("4321");
  });
});
