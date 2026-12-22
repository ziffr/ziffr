// A forecast held for Approval in the Approvals message and by Action link (ticket #3507; GLOSSARY: Forecast, Approval,
// Action link): listed and decided like a value, and left alone once it was replaced.
import { afterEach, describe, expect, it, vi } from "vitest";
import { actOnActionLink, makeActionLink, openActionLink } from "./action-links";
import { setAllowedRange } from "./allowed-range-set";
import { sendApprovalDigests, takeApprovalsReply } from "./approval-digest";
import { db } from "./db";
import { updateMetricDetails } from "./metrics";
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
  const reply = async (text: string) => takeApprovalsReply({ id: (await message())!.id, workspace_id: w.id, recipient_id: sara }, text, { source: "mail", sender: "x@example.test", answer: vi.fn(async () => {}) });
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

  it("is approved by its Action link", async () => {
    const { w, sara, task, rows } = await held();
    const link = (await makeActionLink(w.id, await task(), sara))!;
    expect(link).not.toBeNull();
    const page = await openActionLink(link.code, ADDR);
    if (page.status !== "ok") throw new Error(page.status);
    expect(await actOnActionLink(link.code, page.token, { kind: "approve" }, ADDR)).toMatchObject({ status: "done" });
    expect(await rows()).toMatchObject([{ held: false, approved_by: sara }]);
  });

  it("that was replaced has a link that no longer works", async () => {
    const { w, sara, task, record } = await held();
    const link = (await makeActionLink(w.id, await task(), sara))!;
    await record("888");
    expect(await openActionLink(link.code, ADDR)).toEqual({ status: "gone" });
  });
});
