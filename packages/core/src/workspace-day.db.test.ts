// The Workspace's day against the real database (spec 0077, ticket 1, #1518): near midnight UTC, the Period a value is
// for, what is refused as in the future and what "yesterday" names follow the Workspace's time zone, east and west of
// UTC, never the day of the server's clock.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { submissionForm } from "./page-data";
import { submissionEffects, submitValue, type SubmissionEffects } from "./submissions";
import { workspace } from "./test/db-fixtures";
import { workspaceToday } from "./workspace-clock";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const c of cleanups.splice(0)) await c();
});

/** Effects that send nothing but still run the Workflow. */
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });

/** A Workspace in a time zone, with a daily Metric its Owner submits to, at a fixed moment of the clock. */
async function dailyIn(timeZone: string, now: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(now));
  const w = await workspace();
  cleanups.push(w.cleanup);
  const { error } = await db().from("workspaces").update({ time_zone: timeZone }).eq("id", w.id);
  if (error) throw new Error(`Test setup failed: ${error.message}`);
  const email = `sara-${randomUUID()}@field.test`;
  const sara = await w.person("owner", { email });
  const m = await w.metric(sara, { period: "day", sources: ["web_form", "mail", "api"] });
  const code = await w.token(m.id, sara);
  return { w, sara, email, m, code, actor: w.actor(sara) };
}

describe.each([
  // 00:30 on the 15th in Berlin, still the 14th by UTC.
  { zone: "Europe/Berlin", now: "2026-01-14T23:30:00Z", today: "2026-01-15", yesterday: "2026-01-14", tomorrow: "2026-01-16" },
  // 19:00 on the 14th in California, already the 15th by UTC.
  { zone: "America/Los_Angeles", now: "2026-01-15T03:00:00Z", today: "2026-01-14", yesterday: "2026-01-13", tomorrow: "2026-01-15" },
])("a Workspace in $zone near midnight UTC", ({ zone, now, today, yesterday, tomorrow }) => {
  it("records a value that names no Period for the Workspace's day", async () => {
    const { w, m, actor } = await dailyIn(zone, now);
    expect(await workspaceToday(w.id)).toBe(today);
    expect(await submitObservation(actor, m.slug, { value: 5 }, quiet())).toMatchObject({ ok: true, period: today });
  });

  it("takes the Workspace's day and refuses the next one as in the future", async () => {
    const { m, actor } = await dailyIn(zone, now);
    expect(await submitObservation(actor, m.slug, { value: 5, period: today }, quiet())).toMatchObject({ ok: true, period: today });
    expect(await submitObservation(actor, m.slug, { value: 6, period: tomorrow }, quiet())).toMatchObject({ ok: false, detail: `${tomorrow} is in the future.` });
  });

  it("reads \"yesterday\" as the day before the Workspace's day", async () => {
    const { w, m, email } = await dailyIn(zone, now);
    // By mail: a form link takes only the running Period or one asked for, so it records no unasked "yesterday".
    expect(await submitValue({ source: "mail", sender: email, text: "yesterday 7", workspaceId: w.id }, quiet())).toMatchObject({ ok: true });
    const { data } = await db().from("observations").select("period_start").eq("metric_id", m.id);
    expect(data).toEqual([{ period_start: yesterday }]);
  });

  it("offers the Workspace's day on the form link", async () => {
    const { code } = await dailyIn(zone, now);
    expect(await submissionForm(code)).toMatchObject({ period: today });
  });
});
