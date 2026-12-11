// A Guest who submits a Metric is never shown a value waiting for approval or rejected, when recording on the Metric's
// page or pasting (GLOSSARY: Guest, Submitter, Approval; ticket #2595); an Owner or member who submits it still is.
// Against the real database.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { previewValues, recordPastedValues } from "./paste-values";
import { JANUARY, periodStart } from "./periods";
import { recordingOffer, recordOwnValue } from "./record-own-value";
import { guestMayNotSeeEarlier, submissionEffects, type SubmissionEffects } from "./submissions";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const month = periodStart(new Date(), "month", JANUARY);
const SECRET = "7,777";

/** A Metric two people submit, a member and a Guest; the member's value for this month waits for approval. */
async function setUp(rule: "overwrite" | "reject" | "add") {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member"); const gus = await w.person("guest");
  const m = await w.metric(sara, { name: "Field visits", submission_rule: rule });
  await w.token(m.id, ben); await w.token(m.id, gus); await w.share(m.id, gus); await w.share(m.id, ben);
  const put = async (extra: Record<string, unknown> = {}) => {
    await db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: month, value: 7777, source: "web_form", submitter_id: ben, ...extra });
    await db().from("period_states").insert({ workspace_id: w.id, metric_id: m.id, period_start: month, state: "approval" });
  };
  return { w, m, put, guest: w.actor(gus, "guest"), member: w.actor(ben, "member") };
}

describe("a Guest who submits a Metric", () => {
  it("is not offered the value waiting for approval when recording, a member is", async () => {
    const { m, put, guest, member } = await setUp("overwrite");
    await put();
    const g = await recordingOffer(guest, m.id);
    expect(g?.periods[0].has).toBeNull();
    expect(JSON.stringify(g)).not.toContain(SECRET);
    expect(JSON.stringify(g)).not.toContain("7777");
    expect((await recordingOffer(member, m.id))?.periods[0].has).toContain("7,777");
  });

  it("is not told the waiting value when recording over it, whichever rule applies", async () => {
    for (const rule of ["overwrite", "add", "reject"] as const) {
      const { put, m, guest } = await setUp(rule);
      await put();
      const r = await recordOwnValue(guest, m.id, { value: "5" }, quiet());
      expect(r.detail, rule).not.toMatch(/7[,.]?777/);
    }
  });

  it("still gets the old number from a member's own recording of a held value (not changed for others)", async () => {
    const { put, m, member } = await setUp("reject");
    await put();
    const r = await recordOwnValue(member, m.id, { value: "5" }, quiet());
    expect(r.detail).toMatch(/7[,.]?777/);
  });

  it("is not shown the waiting value by a paste, in the preview or the record", async () => {
    const { put, guest, m } = await setUp("overwrite");
    await put();
    const text = `Field visits\t${month.slice(0, 7)}\t5`;
    const pre = await previewValues(guest, { text });
    expect(JSON.stringify(pre)).not.toMatch(/7[,.]?777/);
    const rec = await recordPastedValues(guest, { text }, quiet());
    expect(JSON.stringify(rec)).not.toMatch(/7[,.]?777/);
    expect(m.id).toBeGreaterThan(0);
  });

  it("is told the member's number in a paste for a member", async () => {
    const { put, member } = await setUp("overwrite");
    await put();
    const pre = await previewValues(member, { text: `Field visits\t${month.slice(0, 7)}\t5` });
    expect(JSON.stringify(pre)).toMatch(/7[,.]?777/);
  });

  it("fails closed: no number for a Contact, a person with no membership or a failed read, one for a member", async () => {
    const { w, m, put, member } = await setUp("reject");
    await put();
    const contact = await w.contact({ email: `c-${Math.random().toString(36).slice(2)}@example.test` });
    expect(await guestMayNotSeeEarlier(w.id, m.id, month, contact)).toBe(true);
    expect(await guestMayNotSeeEarlier(w.id, m.id, month, "nobody")).toBe(true);
    expect(await guestMayNotSeeEarlier(w.id, m.id, month, null)).toBe(true);
    // A read that fails (an id the database cannot read as a number) hides it as well.
    expect(await guestMayNotSeeEarlier(w.id, Number.NaN, month, member.personId)).toBe(true);
    expect(await guestMayNotSeeEarlier(w.id, m.id, month, member.personId)).toBe(false);
    // A period nobody holds shows it to anyone.
    expect(await guestMayNotSeeEarlier(w.id, m.id, "2020-01-01", contact)).toBe(false);
  });
});
