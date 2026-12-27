// The made-up mark (GLOSSARY: Made-up Value; spec 0136, ticket #3662): it survives sealing, a key change and an Undo, and
// comes off with anything a person really sends.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { removeMadeUpValues } from "./held-sending-settings";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { submissionEffects } from "./submissions";
import { submitObservation } from "./api-submissions";
import { workspace } from "./test/db-fixtures";
import { undoValue } from "./undo-value";
import { reencryptionJob } from "./workspace-key-job";
import { forgetWorkspaceKey, installationKeyWrapper, isSealed, sealedVersion } from "./workspace-keys";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 71).toString("base64"); });
afterAll(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);

const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const quiet = { notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue };

async function setup() {
  const w = await workspace("Made up");
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const owner = await w.person("owner");
  const m = await w.metric(owner, { submission_rule: "overwrite" });
  await w.token(m.id, owner);
  const actor = w.actor(owner, "owner");
  await db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: period, value: 5, submitter_id: owner, source: "web_form", made_up: true }).throwOnError();
  const row = async () => (await db().from("observations").select("made_up, value, value_sealed").eq("metric_id", m.id).single().throwOnError()).data!;
  const send = async (value: number) => expect(await submitObservation(actor, m.slug, { value, period }, quiet)).toMatchObject({ ok: true });
  return { w, m, owner, actor, row, send };
}

describe("the made-up mark", () => {
  it("survives sealing and a key change", async () => {
    const t = await setup();
    await reencryptionJob({ only: [t.w.id] });
    expect(isSealed((await t.row()).value_sealed as string)).toBe(true);
    expect((await t.row()).made_up).toBe(true);
    const { wrapped, under } = await installationKeyWrapper().wrap(t.w.id, 2, randomBytes(32));
    await db().from("workspace_keys").update({ retired_at: new Date().toISOString() }).eq("workspace_id", t.w.id).eq("version", 1).throwOnError();
    await db().from("workspace_keys").insert({ workspace_id: t.w.id, version: 2, wrapped, wrapper: "installation", wrapped_under: under }).throwOnError();
    forgetWorkspaceKey(t.w.id);
    await reencryptionJob({ only: [t.w.id] });
    expect(sealedVersion((await t.row()).value_sealed as string)).toBe(2);
    expect((await t.row()).made_up).toBe(true);
    expect(await removeMadeUpValues(t.actor)).toBe(1);
  }, 60_000);

  it("comes off with a real value, returns with its Undo, and stays off for the same number sent for real", async () => {
    const t = await setup();
    await t.send(20);
    expect((await t.row()).made_up).toBe(false);
    await reencryptionJob({ only: [t.w.id] });
    await undoValue(t.actor, { metric: t.m.slug, period });
    expect((await t.row()).made_up).toBe(true);
    // The same number again, from a person: theirs, never removed.
    await t.send(5);
    expect((await t.row()).made_up).toBe(false);
    expect(await removeMadeUpValues(t.actor)).toBe(0);
  }, 60_000);

  it("comes off when only where the value came from changes, and stays when its sender is emptied", async () => {
    const t = await setup();
    await db().from("observations").update({ submitter_id: null }).eq("metric_id", t.m.id).throwOnError();
    expect((await t.row()).made_up).toBe(true);
    await db().from("observations").update({ source: "api" }).eq("metric_id", t.m.id).throwOnError();
    expect((await t.row()).made_up).toBe(false);
  });
});
