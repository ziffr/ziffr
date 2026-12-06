// The Size an Organisation holds, read for the "Activating your Size" page (GLOSSARY: Size, Feature Access), against the real database.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { setCloudFeatureOrganisation, setCloudFeatureSize } from "./feature-access";
import { organisationPlanStatus } from "./plan-status";
import { workspace } from "./test/db-fixtures";

const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
beforeEach(async () => {
  process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
  size = `Size ${randomUUID().slice(0, 8)}`;
  await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
});
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0).reverse()) await c();
  await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED").throwOnError();
});

describe("organisationPlanStatus", () => {
  it("is inactive until Ziffr Cloud pushes a Size, then names it and its end date, and is closed to Guests", async () => {
    const w = await workspace("Plan status"); cleanups.push(w.cleanup);
    const member = await w.person("member");
    const org = (await db().from("workspaces").select("organisation_id").eq("id", w.id).single().throwOnError()).data!.organisation_id as string;
    expect(await organisationPlanStatus(w.actor(member, "member"))).toEqual({ active: false, size: null, endsAt: null });
    await setCloudFeatureSize(caller, { size, values: { release_lists: true } });
    const endsAt = new Date(Date.now() + 14 * 86_400_000).toISOString();
    await setCloudFeatureOrganisation(caller, org, { size, overrides: [{ key: "release_list_recipients", value: 5, reason: "ziffr-cloud: test", endsAt }] });
    const s = await organisationPlanStatus(w.actor(member, "member"));
    expect(s).toMatchObject({ active: true, size });
    expect(new Date(s.endsAt!).toISOString()).toBe(endsAt);
    // A date that has passed is not active.
    expect(await organisationPlanStatus(w.actor(member, "member"), new Date(Date.now() + 30 * 86_400_000))).toEqual({ active: false, size, endsAt: null });
    const guest = await w.person("guest");
    await expect(organisationPlanStatus(w.actor(guest, "guest"))).rejects.toThrow(Forbidden);
  });
});
