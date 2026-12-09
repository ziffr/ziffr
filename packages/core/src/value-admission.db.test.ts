// The daily limits on submitted values, against the real database (GLOSSARY: Installation Settings; sending-limits.ts:
// valuesPerPerson, valuesPerWorkspace, valuesPerFormLink): every way in meets them at the one place a value is taken,
// a refusal records nothing and says nothing of anyone else's count, a value older than 24 hours no longer counts, and
// requests at the same moment share one count. Rows are put into the counter directly, so a limit is reached in a call.
import { afterEach, describe, expect, it, vi } from "vitest";
import { actorForKey, createAccessKey } from "./access-keys";
import { assertRoomForValues, submitObservation } from "./api-submissions";
import { db } from "./db";
import { submitFormLink } from "./form-submit";
import { recordOwnValue } from "./record-own-value";
import type { SubmissionEffects } from "./submissions";
import { valuesOf, workspace } from "./test/db-fixtures";
import { admitSubmitted, ValuesLimited } from "./value-admission";
import type { KeyActor } from "./actor";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { vi.unstubAllEnvs(); for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });

/** Puts `n` admissions into the counter, `hoursAgo` old. */
async function fill(ws: string, n: number, over: { person?: string; link?: string; hoursAgo?: number } = {}) {
  const at = new Date(Date.now() - (over.hoursAgo ?? 0) * 3_600_000).toISOString();
  const rows = Array.from({ length: n }, () => ({ workspace_id: ws, person_id: over.person ?? null, link: over.link ?? null, at }));
  for (let i = 0; i < rows.length; i += 500) { const { error } = await db().from("value_admissions").insert(rows.slice(i, i + 500)); if (error) throw new Error(error.message); }
}

describe("the daily limits on submitted values", () => {
  it("refuses a signed-in person's web form past the limit, records nothing and names no count", async () => {
    vi.stubEnv("ZIFFR_LIMIT_VALUES_PER_PERSON_PER_DAY", "100");
    const w = await ws(); const ann = await w.person("member"); const bob = await w.person("member");
    const m = await w.metric(ann, { period: "month", submission_rule: "keep_both" }); await w.token(m.id, ann);
    await fill(w.id, 100, { person: ann });
    const r = await recordOwnValue(w.actor(ann, "member"), m.id, { value: "5" }, quiet());
    expect(r).toMatchObject({ ok: false, outcome: "rejected_rate_limited" });
    expect(r.detail).toMatch(/Too many values were sent today.*not recorded.*hour.*ask an Owner to raise the limit/);
    expect(r.detail).not.toMatch(/\d{3}/);
    expect(await valuesOf(m.id)).toEqual([]);
    // Another person's day is their own.
    const m2 = await w.metric(bob, { period: "month" }); await w.token(m2.id, bob);
    expect(await recordOwnValue(w.actor(bob, "member"), m2.id, { value: "5" }, quiet())).toMatchObject({ ok: true });
  });

  it("counts a late value for a locked period like any value: refused at the limit, nothing proposed or sent", async () => {
    vi.stubEnv("ZIFFR_LIMIT_VALUES_PER_PERSON_PER_DAY", "100");
    const w = await ws(); const ann = await w.person("member"); const bob = await w.person("member");
    const m = await w.metric(bob, { period: "month", submission_rule: "keep_both" }); await w.token(m.id, ann);
    const { JANUARY, periodStart } = await import("./periods");
    await w.lock(m.id, periodStart(new Date(), "month", JANUARY));
    await fill(w.id, 99, { person: ann });
    const effects = quiet();
    expect(await recordOwnValue(w.actor(ann, "member"), m.id, { value: "5" }, effects)).toMatchObject({ ok: false, outcome: "proposed_locked" });
    const r = await recordOwnValue(w.actor(ann, "member"), m.id, { value: "6" }, effects);
    expect(r).toMatchObject({ ok: false, outcome: "rejected_rate_limited" });
    const { count } = await db().from("actions").select("id", { count: "exact", head: true }).eq("metric_id", m.id);
    expect(count).toBe(1);
    expect(effects.notifyCorrection).toHaveBeenCalledTimes(1);
  });

  it("counts below the limit, and a value older than 24 hours no longer counts", async () => {
    vi.stubEnv("ZIFFR_LIMIT_VALUES_PER_PERSON_PER_DAY", "100");
    const w = await ws(); const ann = await w.person("member");
    const m = await w.metric(ann, { period: "month", submission_rule: "keep_both" }); await w.token(m.id, ann);
    await fill(w.id, 98, { person: ann }); await fill(w.id, 500, { person: ann, hoursAgo: 25 });
    expect(await recordOwnValue(w.actor(ann, "member"), m.id, { value: "1" }, quiet())).toMatchObject({ ok: true });
    expect(await recordOwnValue(w.actor(ann, "member"), m.id, { value: "2" }, quiet())).toMatchObject({ ok: true });
    expect(await recordOwnValue(w.actor(ann, "member"), m.id, { value: "3" }, quiet())).toMatchObject({ ok: false, outcome: "rejected_rate_limited" });
    expect(await valuesOf(m.id)).toHaveLength(2);
  });

  it("limits one form link on its own, for a Member's and a Contact's link, not the person's other links", async () => {
    vi.stubEnv("ZIFFR_LIMIT_VALUES_PER_FORM_LINK_PER_DAY", "20");
    const w = await ws(); const ann = await w.person("member");
    const a = await w.metric(ann, { period: "month", submission_rule: "keep_both" }); const b = await w.metric(ann, { period: "month", submission_rule: "keep_both" });
    const codeA = await w.token(a.id, ann); const codeB = await w.token(b.id, ann);
    await fill(w.id, 20, { link: codeA });
    const r = await submitFormLink(codeA, { value: "7" }, quiet());
    expect(r).toMatchObject({ ok: false, outcome: "rejected_rate_limited" });
    expect(await valuesOf(a.id)).toEqual([]);
    expect(await submitFormLink(codeB, { value: "7" }, quiet())).toMatchObject({ ok: true });
    // The value that was taken counted for its link, and for the person.
    const { count } = await db().from("value_admissions").select("id", { count: "exact", head: true }).eq("link", codeB).eq("person_id", ann);
    expect(count).toBe(1);
    const contact = (await w.contact({ email: `c-${w.id.slice(0, 8)}@example.test` }));
    const c = await w.metric(ann, { period: "month" }); const codeC = await w.token(c.id, contact);
    await fill(w.id, 20, { link: codeC });
    expect(await submitFormLink(codeC, { value: "1" }, quiet())).toMatchObject({ ok: false, outcome: "rejected_rate_limited" });
  });

  it("counts a person's values per Workspace: a full count in one Workspace does not block another", async () => {
    const a = await ws(); const b = await ws(); const who = `person-${a.id}`;
    await fill(a.id, 100, { person: who });
    const ask = (w: string) => db().rpc("admit_values", { p_ws: w, p_person: who, p_link: null, p_n: 1, p_ws_limit: 10_000, p_person_limit: 100, p_link_limit: 300, p_dry: true });
    expect((await ask(a.id)).data?.[0]).toMatchObject({ ok: false, which: "person" });
    expect((await ask(b.id)).data?.[0]).toMatchObject({ ok: true });
  });

  it("counts form link values in a pool of their own: many links cannot use up the room of signed-in people", async () => {
    vi.stubEnv("ZIFFR_LIMIT_VALUES_PER_WORKSPACE_LINKS_PER_DAY", "300");
    const w = await ws(); const ann = await w.person("member");
    const m = await w.metric(ann, { period: "month", submission_rule: "keep_both" }); const code = await w.token(m.id, ann);
    for (let i = 0; i < 3; i++) await fill(w.id, 100, { link: `other-link-${i}-${w.id}` });
    // The link pool is full: a form link is refused in plain words, and records nothing.
    const refused = await submitFormLink(code, { value: "4" }, quiet());
    expect(refused).toMatchObject({ ok: false, outcome: "rejected_rate_limited" });
    expect(JSON.stringify(refused)).toMatch(/Too many values were sent today/);
    expect(await valuesOf(m.id)).toEqual([]);
    // The room of signed-in people is untouched.
    expect(await recordOwnValue(w.actor(ann, "member"), m.id, { value: "5" }, quiet())).toMatchObject({ ok: true });
    expect(await admitSubmitted({ workspaceId: w.id, personId: ann, link: null }, 1, true)).toMatchObject({ ok: true });
    expect(await admitSubmitted({ workspaceId: w.id, personId: ann, link: "another-link" }, 1, true)).toMatchObject({ ok: false });
  });

  it("limits a Workspace over all people, and a key's call is refused with the seconds to wait, nothing recorded", async () => {
    vi.stubEnv("ZIFFR_LIMIT_VALUES_PER_WORKSPACE_PER_DAY", "1000");
    const w = await ws(); const ben = await w.person("member");
    const m = await w.metric(ben, { period: "month" }); await w.token(m.id, ben);
    const { secret } = await createAccessKey(w.actor(ben, "member"), { name: "Export", scopes: ["values:submit"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    const key = (await actorForKey(secret)) as KeyActor;
    await fill(w.id, 1000, { hoursAgo: 1 });
    const err = await submitObservation(key, m.slug, { value: 3 }, quiet()).catch((e) => e);
    expect(err).toBeInstanceOf(ValuesLimited);
    expect(err.retryAfter).toBeGreaterThan(22 * 3600);
    expect(err.retryAfter).toBeLessThanOrEqual(23 * 3600 + 5);
    expect(await valuesOf(m.id)).toEqual([]);
    // A call with several values asks first for all of them: refused whole.
    await expect(assertRoomForValues(key, 5)).rejects.toBeInstanceOf(ValuesLimited);
  });

  it("takes a Workspace's values from a key and admits them one by one, below the limits", async () => {
    const w = await ws(); const ben = await w.person("member");
    const m = await w.metric(ben, { period: "month" }); await w.token(m.id, ben);
    const { secret } = await createAccessKey(w.actor(ben, "member"), { name: "Export", scopes: ["values:submit"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    const key = (await actorForKey(secret)) as KeyActor;
    expect(await submitObservation(key, m.slug, { value: 3 }, quiet())).toMatchObject({ ok: true });
    await expect(assertRoomForValues(key, 5)).resolves.toBeUndefined();
    const { count } = await db().from("value_admissions").select("id", { count: "exact", head: true }).eq("workspace_id", w.id).eq("person_id", ben);
    expect(count).toBe(1);
  });

  it("shares one count between requests at the same moment", async () => {
    const w = await ws(); const ann = await w.person("member");
    await fill(w.id, 90, { person: ann });
    // 30 at the same moment with room for 10: exactly ten get in.
    const racers = await Promise.all(Array.from({ length: 30 }, async () => (await db().rpc("admit_values", { p_ws: w.id, p_person: ann, p_link: null, p_n: 1, p_ws_limit: 100_000, p_person_limit: 100, p_link_limit: 100, p_dry: false })).data));
    expect(racers.filter((r) => (r as { ok: boolean }[])[0].ok)).toHaveLength(10);
    const { count } = await db().from("value_admissions").select("id", { count: "exact", head: true }).eq("person_id", ann);
    expect(count).toBe(100);
  });

  it("never counts the demo, whose visits have their own budget", async () => {
    const { DEMO_WORKSPACE_ID } = await import("./team");
    // The demo guard refuses any write to value_admissions there, so nothing can be filled in first: asking for far
    // more than every limit allows must still be admitted, and must leave no row (the guard would have refused one).
    // Everyone in the demo acts as the same people: no shared count, so no visitor can lock the others out.
    expect(await admitSubmitted({ workspaceId: DEMO_WORKSPACE_ID, personId: "someone", link: null }, 1_000_000, true)).toMatchObject({ ok: true });
    expect(await admitSubmitted({ workspaceId: DEMO_WORKSPACE_ID, personId: "someone", link: null }, 1_000_000)).toMatchObject({ ok: true });
    expect((await db().from("value_admissions").select("id", { count: "exact", head: true }).eq("workspace_id", DEMO_WORKSPACE_ID)).count).toBe(0);
  });

  it("counts Feed and pasted values apart: a full bulk count never refuses a person's answer", async () => {
    vi.stubEnv("ZIFFR_LIMIT_VALUES_PER_WORKSPACE_BULK_PER_DAY", "10000");
    const w = await ws(); const ann = await w.person("member");
    const m = await w.metric(ann, { period: "month" }); await w.token(m.id, ann);
    for (let i = 0; i < 10; i++) await db().rpc("admit_values", { p_ws: w.id, p_person: null, p_link: null, p_n: 1000, p_ws_limit: 10_000, p_person_limit: 100, p_link_limit: 100, p_dry: false, p_bulk: true });
    expect(await admitSubmitted({ workspaceId: w.id, personId: null, link: null, bulk: true }, 1, true)).toMatchObject({ ok: false });
    expect(await recordOwnValue(w.actor(ann, "member"), m.id, { value: "5" }, quiet())).toMatchObject({ ok: true });
    // And people's values do not use up the bulk room.
    expect((await db().from("value_admissions").select("id", { count: "exact", head: true }).eq("workspace_id", w.id).eq("bulk", false)).count).toBe(1);
  });

  it("counts a value only when it is written: one refused for another reason uses no count", async () => {
    const w = await ws(); const ann = await w.person("member");
    const m = await w.metric(ann, { period: "month", submission_rule: "keep_both" }); await w.token(m.id, ann);
    expect(await recordOwnValue(w.actor(ann, "member"), m.id, { value: "no number here" }, quiet())).toMatchObject({ ok: false });
    expect((await db().from("value_admissions").select("id", { count: "exact", head: true }).eq("workspace_id", w.id)).count).toBe(0);
  });
});
