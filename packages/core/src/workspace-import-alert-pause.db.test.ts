// An imported Alert that cannot be paused is taken back: no Alert is ever left active by an import (spec 0111 ticket 4).
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";
import { writeAlert, emptyTally, AlertNotPausedError } from "./workspace-import-after";
import { writeWorkspaceExportAll } from "./workspace-export-file";
import { importStatus, startWorkspaceImport } from "./workspace-import";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { createAlert } from "./alerts";

vi.mock("./alerts", async (original) => ({ ...(await original<typeof import("./alerts")>()), updateAlert: vi.fn(async () => { throw new Error("The pause failed."); }) }));
void createAlert;
afterEach(() => vi.restoreAllMocks());

/** Makes deleting an Alert fail, as the database might, leaving every other table alone. */
function failAlertDeletes(): void {
  const client = db();
  const from = client.from.bind(client);
  vi.spyOn(client, "from").mockImplementation(((table: string) => {
    const builder = from(table);
    if (table !== "alerts") return builder;
    return new Proxy(builder, { get: (t, k) => (k === "delete" ? () => ({ eq: () => ({ eq: () => Promise.resolve({ error: { message: "refused" } }) }) }) : Reflect.get(t, k)) });
  }) as typeof client.from);
}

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

  it("stops with a named fault, not a refusal, when the Alert can be neither paused nor taken back", async () => {
    const w = await workspace("Home");
    try {
      const owner = await w.person("owner", { email: "o2@example.test" });
      const metric = await w.metric(owner);
      failAlertDeletes();
      const r = { kind: "alert", metric: "m1", person: "me", condition: "below", level: "5", delivery: "email", includeUnapproved: false, paused: false } as WorkspaceExportRecord & { kind: "alert" };
      await expect(writeAlert(w.actor(owner), r, metric.id, true, emptyTally())).rejects.toBeInstanceOf(AlertNotPausedError);
    } finally { vi.restoreAllMocks(); await w.cleanup(); }
  });

  it("a whole import stops and is undone when an Alert can be neither paused nor taken back", async () => {
    const w = await workspace("Home");
    const email = `owner-${randomUUID().slice(0, 8)}@example.test`;
    try {
      const owner = await w.person("owner", { email });
      const records = [
        { kind: "header", format: "ziffr.workspace-export/4", ziffr: "0.50.0", exportedAt: "2026-12-01T10:00:00Z", workspace: { name: "Acme", timeZone: "Europe/Berlin", yearStart: 1 } },
        { kind: "person", id: "me", name: "The importer", email, role: "admin", groups: [] },
        { kind: "metric", id: "m1", key: "orders", metric: { format: "ziffr.metric/1", name: "Orders", period: "month", aggregation: "sum", polarity: "higher" } },
        { kind: "value", metric: "m1", period: "2026-04-01", value: 14 },
        { kind: "alert", metric: "m1", person: "me", condition: "below", level: "5", delivery: "email", includeUnapproved: false, paused: false },
      ] as WorkspaceExportRecord[];
      const p = join(tmpdir(), `ziffr-import-${randomUUID()}`);
      await writeFile(p, await writeWorkspaceExportAll(records));
      failAlertDeletes();
      const { id, done } = await startWorkspaceImport(owner, p, {});
      await done;
      vi.restoreAllMocks();
      const status = (await importStatus(owner, id))!;
      expect(status.status).toBe("failed");
      const { data: job } = await db().from("workspace_imports").select("workspace_id").eq("id", id).single();
      if (job?.workspace_id) {
        const { data: ws } = await db().from("workspaces").select("id").eq("id", job.workspace_id);
        expect(ws ?? []).toEqual([]);
        const { data: alerts, error } = await db().from("alerts").select("id").eq("workspace_id", job.workspace_id);
        expect(error).toBeNull();
        expect(alerts ?? []).toEqual([]);
      }
    } finally { vi.restoreAllMocks(); await w.cleanup(); }
  });
});
