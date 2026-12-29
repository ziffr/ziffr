// A paste that names new numbers, against the database (spec 0146; GLOSSARY: Metric, Dashboard, Share).
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { getMetrics } from "./workspace-data";
import { sendPaste, type PasteSent } from "./paste-create";
import { createViewLink } from "./view-links";
import { deliverPrompt } from "./deliveries";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { opened, workspace } from "./test/db-fixtures";
import { admitSubmitted } from "./value-admission";
import { previewValues } from "./paste-values";

// The Workspace's daily limit is Installation-wide, so it is answered here rather than changed in the shared database.
vi.mock("./value-admission", async (original) => {
  const real = await original<typeof import("./value-admission")>();
  return { ...real, admitSubmitted: vi.fn(real.admitSubmitted) };
});
const FULL = { ok: false, retryAfter: 60, detail: "Too many values were sent today." } as const;

vi.setConfig({ testTimeout: 240_000, hookTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const paste = (name: string) => `Name\tPeriod\tValue\n${name}\t2026-01\t5`;

function sent(r: Awaited<ReturnType<typeof sendPaste>>): PasteSent {
  if (!r.ok) throw new Error(`refused: ${r.reason}: ${r.detail}`);
  return r;
}
const metricsOn = async (dashboard: number) => (await db().from("widgets").select("metric_ids").eq("dashboard_id", dashboard)).data!.length;
/** The Workspace's Metrics as the database holds them, with their names opened. */
async function named(wsId: string) {
  const rows = (await db().from("metrics").select("id, added_from_paste").eq("workspace_id", wsId)).data!;
  return (await getMetrics(wsId)).map((m) => ({ name: m.name, owner_id: m.owner_id, added_from_paste: rows.find((r) => r.id === m.id)?.added_from_paste }));
}

describe("sending a paste with new numbers", () => {
  it("creates only the ticked ones, records their values and puts them on the person's dashboard", async () => {
    const w = await ws();
    const actor = await w.actor(await w.person("member"), "member");
    const r = sent(await sendPaste(actor, { text: `${paste("Cash in bank")}\nOpen orders\t2026-01\t7`, create: [{ name: "Cash in bank", period: "month" }, { name: "Not in the paste", period: "month" }] }, quiet()));
    expect(r.created).toEqual(["Cash in bank"]);
    expect(await named(w.id)).toEqual([{ name: "Cash in bank", owner_id: actor.personId, added_from_paste: true }]);
    expect(r.counts.recorded + r.counts.history).toBe(1);
    expect(await metricsOn(r.dashboardId!)).toBe(1);
  });

  it("does not put a number on a dashboard others can see", async () => {
    const w = await ws();
    const actor = await w.actor(await w.person("member"), "member");
    const other = await w.person("member");
    const first = sent(await sendPaste(actor, { text: paste("Cash in bank"), create: [{ name: "Cash in bank", period: "month" }] }, quiet()));
    const { error } = await db().from("shares").insert({ workspace_id: w.id, object_type: "dashboard", object_id: first.dashboardId!, user_id: other, role: "viewer" });
    expect(error).toBeNull();
    const second = sent(await sendPaste(actor, { text: paste("Open orders"), create: [{ name: "Open orders", period: "month" }] }, quiet()));
    expect(second.dashboardId).not.toBe(first.dashboardId);
    expect(await metricsOn(first.dashboardId!)).toBe(1);
    expect(await metricsOn(second.dashboardId!)).toBe(1);
    const third = sent(await sendPaste(actor, { text: paste("Headcount"), create: [{ name: "Headcount", period: "month" }] }, quiet()));
    expect(third.dashboardId).toBe(second.dashboardId);
  });

  it("does not put a number on a dashboard a View Link opens", async () => {
    const w = await ws();
    const actor = await w.actor(await w.person("owner"), "owner");
    const first = sent(await sendPaste(actor, { text: paste("Cash in bank"), create: [{ name: "Cash in bank", period: "month" }] }, quiet()));
    const expires = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    await createViewLink(actor, "dashboard", first.dashboardId!, { label: "", expires, frozen: false });
    const second = sent(await sendPaste(actor, { text: paste("Open orders"), create: [{ name: "Open orders", period: "month" }] }, quiet()));
    expect(second.dashboardId).not.toBe(first.dashboardId);
    expect(await metricsOn(first.dashboardId!)).toBe(1);
  });

  it("creates nothing when the Workspace's limit for the day is used up", async () => {
    const w = await ws();
    const actor = await w.actor(await w.person("member"), "member");
    vi.mocked(admitSubmitted).mockResolvedValueOnce(FULL);
    const r = await sendPaste(actor, { text: paste("Cash in bank"), create: [{ name: "Cash in bank", period: "month" }] }, quiet());
    expect(r).toMatchObject({ ok: false, reason: "daily_limit" });
    expect(await named(w.id)).toEqual([]);
  });

  it("names what was created when recording is refused afterwards", async () => {
    const w = await ws();
    const actor = await w.actor(await w.person("member"), "member");
    vi.mocked(admitSubmitted).mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce(FULL);
    const r = await sendPaste(actor, { text: paste("Cash in bank"), create: [{ name: "Cash in bank", period: "month" }] }, quiet());
    expect(r).toMatchObject({ ok: false, detail: expect.stringContaining("hold no values yet: Cash in bank") });
  });

  it("refuses a paste the screen showed for another Workspace", async () => {
    const w = await ws();
    const actor = await w.actor(await w.person("member"), "member");
    const input = { text: paste("Cash in bank"), workspaceId: "d3e00000-0000-4000-8000-00000000ffff" };
    expect(await previewValues(actor, input)).toMatchObject({ ok: false, reason: "other_workspace" });
    expect(await sendPaste(actor, { ...input, create: [{ name: "Cash in bank", period: "month" }] }, quiet())).toMatchObject({ ok: false, reason: "other_workspace" });
    expect(await sendPaste(actor, input, quiet())).toMatchObject({ ok: false, reason: "other_workspace" });
    expect(await named(w.id)).toEqual([]);
  });

  it("tells a Guest which names they may not create", async () => {
    const w = await ws();
    const actor = await w.actor(await w.person("guest"), "guest");
    const r = await previewValues(actor, { text: paste("Cash in bank") });
    expect(r).toMatchObject({ ok: true, mayNotCreate: true, unknown: [{ name: "Cash in bank" }] });
  });

  it("refuses a Guest, who may not create", async () => {
    const w = await ws();
    const actor = await w.actor(await w.person("guest"), "guest");
    await expect(sendPaste(actor, { text: paste("Cash in bank"), create: [{ name: "Cash in bank", period: "month" }] }, quiet())).rejects.toThrow();
    expect(await named(w.id)).toEqual([]);
  });

  it("ends the reminder for a number added this way in Add my numbers", async () => {
    vi.stubEnv("ZIFFR_SITE_URL", "https://ziffr.example");
    cleanups.push(async () => { vi.unstubAllEnvs(); });
    const w = await ws();
    const person = await w.person("member");
    const actor = await w.actor(person, "member");
    sent(await sendPaste(actor, { text: paste("Cash in bank"), create: [{ name: "Cash in bank", period: "month" }] }, quiet()));
    const metricId = (await getMetrics(w.id))[0].id;
    expect(await deliverPrompt({ metricId, submitterId: person, via: "email" })).toBeTruthy();
    const { data } = await db().from("deliveries").select("*").eq("workspace_id", w.id).eq("recipient_id", person).eq("kind", "prompt");
    expect(data).toHaveLength(1);
    expect(String((await opened("deliveries", w.id, data))[0].body)).toContain(`Add my numbers: https://ziffr.example/paste-values?w=${w.id}`);
  });
});

