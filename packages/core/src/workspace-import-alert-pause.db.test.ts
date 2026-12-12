// An imported Alert that cannot be paused is taken back: no Alert is ever left active by an import (spec 0111 ticket 4).
import { describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";
import { writeAlert, emptyTally } from "./workspace-import-after";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { createAlert } from "./alerts";

vi.mock("./alerts", async (original) => ({ ...(await original<typeof import("./alerts")>()), updateAlert: vi.fn(async () => { throw new Error("The pause failed."); }) }));
void createAlert;

describe("an Alert whose pause fails", () => {
  it("leaves no Alert behind, active or not", async () => {
    const w = await workspace("Home");
    try {
      const owner = await w.person("owner", { email: "o@example.test" });
      const metric = await w.metric(owner);
      const actor = w.actor(owner);
      const tally = emptyTally();
      const r = { kind: "alert", metric: "m1", person: "me", condition: "below", level: "5", delivery: "email", includeUnapproved: false, paused: false } as WorkspaceExportRecord & { kind: "alert" };
      await writeAlert(actor, r, metric.id, true, tally);
      expect(tally.alertsLeftOut).toBe(1);
      const { data } = await db().from("alerts").select("id, paused_by_person").eq("workspace_id", w.id);
      expect(data ?? []).toEqual([]);
      expect(tally.alerts).toBe(0);
    } finally { await w.cleanup(); }
  });
});
