// The reminders of a Trial Workspace that is kept at its end, against the real database (GLOSSARY: Trial Workspace): two to the
// Owner, each once, with the numbers in effect; none to a paying Organisation, a Workspace being deleted or its other people.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { setCloudFeatureOrganisation } from "./feature-access";
import { forgetStoredSettings } from "./settings-in-effect";
import { hostedInstallation, opened, organisationIdOf, workspace } from "./test/db-fixtures";
import { remindEndingTrials } from "./trial-end";
import { syncDefaultLimit } from "./workspace-limits";

const SETTINGS = ["ZIFFR_TRIAL_THEN", "ZIFFR_CLOUD_KEY", "ZIFFR_DEFAULT_PEOPLE_ALLOWANCE", "ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE", "ZIFFR_DEFAULT_METRICS_LIMIT"];
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const name of SETTINGS) delete process.env[name];
  forgetStoredSettings();
  await syncDefaultLimit(true);
  for (const c of cleanups.splice(0).reverse()) await c();
});

const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

async function trial(hours: number, numbers: Record<string, string> = { ZIFFR_DEFAULT_PEOPLE_ALLOWANCE: "2", ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE: "1", ZIFFR_DEFAULT_METRICS_LIMIT: "10" }) {
  // Once a test, and first, so that it is undone last: hosted cannot be switched off while an Organisation exists.
  if (!cleanups.length) cleanups.push(await hostedInstallation());
  const w = await workspace("Kept");
  cleanups.push(async () => { await w.cleanup(); });
  const owner = await w.person("owner", { email: `o-${randomUUID().slice(0, 8)}@example.test` });
  await w.person("member", { email: `m-${randomUUID().slice(0, 8)}@example.test` });
  const org = await organisationIdOf(w.id);
  cleanups.push(async () => { await db().from("feature_access_organisations").delete().eq("organisation_id", org); });
  Object.assign(process.env, numbers, { ZIFFR_TRIAL_THEN: "keep", ZIFFR_CLOUD_KEY: "k".repeat(40) });
  forgetStoredSettings();
  await syncDefaultLimit(true);
  const setEnd = (h: number) => db().from("workspaces").update({ trial_ends_at: inHours(h) }).eq("id", w.id).throwOnError();
  await setEnd(hours);
  const sent = async () => await opened("deliveries", w.id, (await db().from("deliveries").select("id, recipient_id, subject, body").eq("workspace_id", w.id).eq("kind", "notice").order("id")).data);
  return { id: w.id, org, owner, setEnd, sent };
}

describe("the reminders of a kept trial", () => {
  it("reaches the Owner three days before and on the last day, once each, with the numbers in effect", async () => {
    const t = await trial(60);
    await remindEndingTrials(); await remindEndingTrials();
    expect(await t.sent()).toHaveLength(1);
    await t.setEnd(20);
    await remindEndingTrials(); await remindEndingTrials();
    const [first, last, ...more] = await t.sent();
    expect(more).toEqual([]);
    expect([first.recipient_id, last.recipient_id]).toEqual([t.owner, t.owner]);
    expect(first.subject).toMatch(/^Your Ziffr trial ends on \d{1,2} \w+ \d{4}$/);
    expect(last.subject).toBe("Last day of your Ziffr trial");
    expect(first.body).toContain("nothing gets deleted");
    expect(first.body).toContain("• 1 Workspace\n• 10 Metrics\n• 2 people");
    expect(first.body).toContain("choose Change Size");
    expect(first.body).toMatch(/\/settings\/workspace$/);
  });

  it("leaves out a line with no limit, and the whole list when there is none", async () => {
    const some = await trial(60, { ZIFFR_DEFAULT_METRICS_LIMIT: "10" });
    await remindEndingTrials();
    const body = (await some.sent())[0].body as string;
    expect(body).toContain("• 10 Metrics in each Workspace");
    expect(body).not.toMatch(/• \d+ (Workspaces?|people|person)$/m);
    delete process.env.ZIFFR_DEFAULT_METRICS_LIMIT;
    forgetStoredSettings();
    await syncDefaultLimit(true);
    await some.setEnd(20);
    await remindEndingTrials();
    expect((await some.sent())[1].body).not.toContain("•");
  });

  it("is not sent to a paying Organisation or for a Workspace being deleted", async () => {
    const paying = await trial(20);
    await setCloudFeatureOrganisation({ cloud: true } as never, paying.org, { size: "Team", paidPlan: false, overrides: [] });
    const going = await trial(20);
    await db().from("workspaces").update({ deleting_at: new Date().toISOString() }).eq("id", going.id).throwOnError();
    await remindEndingTrials();
    expect(await paying.sent()).toEqual([]);
    expect(await going.sent()).toEqual([]);
  });
});
