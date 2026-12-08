// The upgrade box against the real database: only the Billing Owner of a Trial Workspace, or of a Workspace on the
// Installation's default Workspace Limit, on hosted Ziffr, is told anything.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { setCloudFeatureOrganisation } from "./feature-access";
import { forgetStoredSettings } from "./settings-in-effect";
import { hostedInstallation, organisationIdOf, workspace } from "./test/db-fixtures";
import { upgradeOffer } from "./upgrade-offer";
import { syncDefaultLimit } from "./workspace-limits";

const env = { ZIFFR_CLOUD_KEY: "k".repeat(40), ZIFFR_CLOUD_URL: "https://cloud.example.test" };
const cleanups: (() => Promise<void>)[] = [];
beforeEach(async () => { process.env.ZIFFR_DEFAULT_METRICS_LIMIT = "3"; await syncDefaultLimit(true); });
afterEach(async () => {
  for (const name of ["ZIFFR_DEFAULT_METRICS_LIMIT", "ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE", "ZIFFR_DEFAULT_PEOPLE_ALLOWANCE", "ZIFFR_CLOUD_KEY"]) delete process.env[name];
  forgetStoredSettings();
  await syncDefaultLimit(true);
  for (const c of cleanups.splice(0).reverse()) await c();
});
async function ws() { const w = await workspace("Upgrade"); cleanups.push(w.cleanup); return w; }
const trial = (id: string, days: number) => db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + days * 86_400_000).toISOString() }).eq("id", id).throwOnError();
const size = (id: string) => db().from("workspace_limits").insert({ workspace_id: id, metrics: 50, label: "Small", set_by: "cloud" }).throwOnError();

describe("upgradeOffer", () => {
  it("tells the Billing Owner the Metrics held of the default limit", async () => {
    const w = await ws(); const sara = await w.person("owner");
    await w.metric(sara);
    expect(await upgradeOffer(w.actor(sara), env)).toEqual({ kind: "free", metrics: 1, limit: 3 });
  });

  it("tells nobody else: another Owner, an Admin, a Member, a key, self-hosted", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ola = await w.person("owner"); const ada = await w.person("admin"); const ben = await w.person("member");
    expect(await upgradeOffer(w.actor(ola), env)).toBeNull();
    expect(await upgradeOffer(w.actor(ada, "admin"), env)).toBeNull();
    expect(await upgradeOffer(w.actor(ben, "member"), env)).toBeNull();
    // A claimed role does not help: the Billing Owner is read from the database.
    expect(await upgradeOffer(w.actor(ben, "owner"), env)).toBeNull();
    expect(await upgradeOffer({ ...w.actor(sara), key: { id: "k" } } as never, env)).toBeNull();
    expect(await upgradeOffer(w.actor(sara), {})).toBeNull();
  });

  it("says nothing for a bought plan, a Practice Workspace or no default limit", async () => {
    const w = await ws(); const sara = await w.person("owner");
    await size(w.id);
    expect(await upgradeOffer(w.actor(sara), env)).toBeNull();
    // Bought while the trial's date is still there.
    await trial(w.id, 5);
    expect(await upgradeOffer(w.actor(sara), env)).toBeNull();
    const p = await workspace("Upgrade practice", { practice: true }); cleanups.push(p.cleanup);
    const person = await p.person("owner", { id: (await db().from("workspaces").select("practice_for").eq("id", p.id).single()).data!.practice_for as string });
    expect(await upgradeOffer(p.actor(person), env)).toBeNull();
    const w2 = await ws(); const eva = await w2.person("owner");
    delete process.env.ZIFFR_DEFAULT_METRICS_LIMIT; await syncDefaultLimit(true);
    expect(await upgradeOffer(w2.actor(eva), env)).toBeNull();
  });

  it("offers under the allowances of an Organisation that is not paying, never once it pays", async () => {
    cleanups.push(await hostedInstallation());
    const w = await ws(); const sara = await w.person("owner");
    const org = await organisationIdOf(w.id);
    cleanups.push(async () => { await db().from("feature_access_organisations").delete().eq("organisation_id", org); });
    Object.assign(process.env, { ZIFFR_CLOUD_KEY: env.ZIFFR_CLOUD_KEY, ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE: "1", ZIFFR_DEFAULT_PEOPLE_ALLOWANCE: "2" });
    forgetStoredSettings();
    const push = (size: string | null, paidPlan: boolean) => setCloudFeatureOrganisation({ cloud: true } as never, org, { size, paidPlan, overrides: [] });

    await push(null, false);
    expect(await upgradeOffer(w.actor(sara), env)).toEqual({ kind: "free", metrics: 0, limit: 3 });
    await trial(w.id, 9);
    expect(await upgradeOffer(w.actor(sara), env)).toMatchObject({ kind: "trial", daysLeft: 9 });

    // A paid plan that names no number turns the trial into an ordinary Workspace and offers nothing.
    await push(null, true);
    expect(await upgradeOffer(w.actor(sara), env)).toBeNull();
    // A trial's date left behind in a paying Organisation still offers nothing.
    await trial(w.id, 9);
    expect(await upgradeOffer(w.actor(sara), env)).toBeNull();

    await push(null, false);
    expect(await upgradeOffer(w.actor(sara), env)).toMatchObject({ kind: "trial" });
  });

  it("tells the Billing Owner the days left of a trial", async () => {
    const w = await ws(); const sara = await w.person("owner");
    await trial(w.id, 9);
    const offer = await upgradeOffer(w.actor(sara), env);
    expect(offer).toMatchObject({ kind: "trial", daysLeft: 9 });
    if (offer?.kind !== "trial") throw new Error("no trial");
    // 5 of the default 14 days are gone.
    expect(offer.used).toBeCloseTo(5 / 14);
  });
});
