// The Installation's audit page against the real database (spec 0084 ticket B7): only an Installation Admin reads it,
// filters are checked by shape, and a line holds ids, a kind, a time and an address, never a name, an email or content.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { recordInstallationEvent } from "./installation-admins";
import { AUDIT_PAGE_SIZE, installationAuditPage } from "./installation-audit";

const admin = { personId: `t-${randomUUID()}`, email: "audit-admin@example.test" };
const outsider = { personId: `t-${randomUUID()}`, email: "audit-out@example.test" };
const actorId = randomUUID();
const targetId = randomUUID();
let before: { person_id: string; added_by: string | null; added_at: string }[] = [];

beforeAll(async () => {
  before = ((await db().from("installation_admins").select("*")).data ?? []) as typeof before;
  for (const p of [admin, outsider]) {
    const { error } = await db().from("profiles").insert({ id: p.personId, name: "Audit Test Name", role: "", color: "#000", email: p.email });
    if (error) throw error;
  }
  await db().from("installation_admins").insert({ person_id: admin.personId });
  await recordInstallationEvent(actorId, "user.blocked", targetId, "203.0.113.9");
  await recordInstallationEvent(actorId, "setting.set", "mail_host");
});
afterAll(async () => {
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().in("id", [admin.personId, outsider.personId]);
  expect(before).toBeDefined();
});

describe("the Audit page read", () => {
  it("gives a person who is not an Installation Admin nothing", async () => {
    await expect(installationAuditPage(outsider)).rejects.toThrow();
  });

  it("filters by person, kind, target and day, and shows only ids, kinds, times and the address", async () => {
    const r = await installationAuditPage(admin, { person: actorId, kind: "user.blocked", target: targetId, from: "2000-01-01", to: "2999-12-31" });
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]).toMatchObject({ actorId, kind: "user.blocked", targetId, networkAddress: "203.0.113.9" });
    const keys = new Set(r.lines.flatMap((l) => Object.keys(l)));
    expect([...keys].sort()).toEqual(["actorId", "at", "id", "kind", "networkAddress", "targetId"]);
    const all = JSON.stringify(await installationAuditPage(admin, { person: actorId }));
    expect(all).not.toMatch(/Audit Test Name|@example|mail_host/);
  });

  it("drops a malformed filter instead of passing it on, and pages by 50", async () => {
    const r = await installationAuditPage(admin, { person: "x' or 1=1 --", kind: "nope.nope", target: "12", from: "2026-02-31", to: "soon", page: "-3" });
    expect(r.used).toEqual({ person: "", kind: "", target: "", from: "", to: "" });
    expect(r.page).toBe(1);
    expect(r.lines.length).toBeLessThanOrEqual(AUDIT_PAGE_SIZE);
  });
});
