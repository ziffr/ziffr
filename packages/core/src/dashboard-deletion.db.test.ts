// Deleting a dashboard (GLOSSARY: Dashboard) against the real database: the owner alone, with the typed name; what goes
// with it and what stays; a key and the demo refused.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused, type Actor } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { deleteDashboard } from "./dashboard-deletion";
import { db } from "./db";
import { DemoReadOnly } from "./demo";
import { pinDashboard } from "./pinned-dashboards";
import { share } from "./sharing";
import { createViewLink } from "./view-links";
import { DEMO_WORKSPACE_ID } from "./team";
import { takeSnapshot } from "./snapshots";
import { auditRowsOf, workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const count = async (table: string, col: string, id: number) => (await db().from(table).select("*", { count: "exact", head: true }).eq(col, id)).count;

describe("deleteDashboard", () => {
  it("deletes at once with its children, and keeps Metrics and values", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara);
    const a = w.actor(sara);
    const d = await createDashboard(a, "Board");
    const other = await createDashboard(a, "Other");
    await placeWidget(a, d, { type: "metric", id: m.id });
    await share(a, "dashboard", d, ben, "viewer");
    await pinDashboard(a, d);
    await db().from("memberships").update({ home_dashboard_id: d }).eq("workspace_id", w.id).eq("user_id", sara);
    const inDays = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    await createViewLink(a, "dashboard", d, { label: "", expires: inDays, frozen: false });
    const snap = await takeSnapshot(a, d, { kind: "month", start: "2026-01-01" });
    expect(await count("dashboard_snapshots", "id", snap)).toBe(1);
    await deleteDashboard(a, d, "Board");
    expect(await count("dashboards", "id", d)).toBe(0);
    for (const t of ["widgets", "dashboard_snapshots", "pinned_dashboards"]) expect(await count(t, "dashboard_id", d)).toBe(0);
    for (const t of ["shares", "view_links"]) expect((await db().from(t).select("id").eq("workspace_id", w.id).eq("object_type", "dashboard").eq("object_id", d)).data).toHaveLength(0);
    expect((await db().from("memberships").select("home_dashboard_id").eq("workspace_id", w.id).eq("user_id", sara).single()).data!.home_dashboard_id).toBeNull();
    expect(await count("dashboards", "id", other)).toBe(1);
    expect(await count("metrics", "id", m.id)).toBe(1);
    expect(await auditRowsOf(w.id, "dashboard.deleted")).toHaveLength(1);
  });
  it("refuses a wrong name, an Editor, a Member, a stranger's dashboard and a key", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ed = await w.person("member"); const adm = await w.person("admin");
    const a = w.actor(sara);
    const d = await createDashboard(a, "Board");
    await share(a, "dashboard", d, ed, "editor");
    await expect(deleteDashboard(a, d, "board")).rejects.toBeInstanceOf(Refused);
    await expect(deleteDashboard(a, d, "")).rejects.toBeInstanceOf(Refused);
    await expect(deleteDashboard(w.actor(ed, "member"), d, "Board")).rejects.toBeInstanceOf(Forbidden);
    await expect(deleteDashboard(w.actor(adm, "admin"), d, "Board")).rejects.toBeInstanceOf(Forbidden);
    await expect(deleteDashboard({ ...a, key: { id: "k", scopes: [] } } as unknown as Actor, d, "Board")).rejects.toBeInstanceOf(Forbidden);
    await expect(deleteDashboard(a, 999_999_999, "Board")).rejects.toBeInstanceOf(Forbidden);
    expect(await count("dashboards", "id", d)).toBe(1);
  });
  it("is refused in the demo", async () => {
    const w = await ws(); const sara = await w.person("owner");
    await expect(deleteDashboard({ ...w.actor(sara), workspaceId: DEMO_WORKSPACE_ID }, 1, "x")).rejects.toBeInstanceOf(DemoReadOnly);
  });
});
