// Installation Overview "Needs you" counts against the real database (spec 0084, B13): only an Installation Admin reads
// them, and they are numbers.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { installationNeeds } from "./installation-needs";
import { installationAdmin, workspace } from "./test/db-fixtures";
import { db } from "./db";

let admin: Awaited<ReturnType<typeof installationAdmin>>;
beforeAll(async () => { delete process.env.ZIFFR_INSTALLATION_ADMINS; admin = await installationAdmin(); });
afterAll(async () => { await admin.cleanup(); });

describe("installationNeeds", () => {
  it("gives nothing to someone who is not an Installation Admin", async () => {
    const w = await workspace("Needs");
    try { const o = await w.person("owner"); await expect(installationNeeds({ personId: o })).rejects.toBeInstanceOf(Forbidden); } finally { await w.cleanup(); }
  });

  it("counts a trial ending within 7 days, and only counts", async () => {
    const before = await installationNeeds(admin.actor);
    const w = await workspace("Ending");
    try {
      await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 3 * 86_400_000).toISOString() }).eq("id", w.id);
      const after = await installationNeeds(admin.actor);
      expect(after.trialsEnding).toBe(before.trialsEnding + 1);
      expect(Object.keys(after).sort()).toEqual(["deletionsFailed", "deletionsWaiting", "neverSignedIn", "trialsEnding"]);
    } finally { await w.cleanup(); }
  });
});
