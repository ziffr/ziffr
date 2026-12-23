// Check my setup (spec 0130, decision 4; GLOSSARY: Feed Check) against the real database: each state it reports, who may run it,
// that a Metric the person may not change is only counted, that the answer holds no secret or value, that a pasted Feed Key is
// compared and kept nowhere, and that checks and wrong keys are limited.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, revokeFeedKey } from "./feeds";
import { checkFeedSetup, FeedCheckSlowDown, FEED_CHECKS_PER_MINUTE, WRONG_KEYS_PER_PERSON_PER_HOUR, WRONG_KEYS_PER_WORKSPACE_PER_HOUR } from "./feed-check";
import { setFeedFigure } from "./feeds";
import { automationTemplateFor, templateFigureNames } from "./feed-template-download";
import { DEMO_WORKSPACE_ID } from "./team";
import { opened, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); vi.restoreAllMocks(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** A Workspace with an Owner, a Feed "CRM" and one key. */
async function withFeed() {
  const w = await ws(); const sara = await w.person("owner");
  const a = w.actor(sara);
  const { id: feedId } = await createFeed(a, "CRM");
  const { id: keyId, secret } = await createFeedKey(a, feedId, { name: "Nightly", expiresOn: inDays(30) });
  return { w, sara, a, feedId, keyId, secret };
}
const expect_ = async (feedId: string, metricId: number, wsId: string) => { await db().from("feed_expected_metrics").insert({ feed_id: feedId, metric_id: metricId, workspace_id: wsId }); };

describe("the figure against the template", () => {
  it("reads the figure names of a template that has a table, and none for one that has not", () => {
    const names = templateFigureNames("hubspot-forecast");
    expect(names.length).toBeGreaterThan(0);
    expect(names).toEqual(expect.arrayContaining(["closed", "pipeline"]));
    expect(names.every((n) => n === n.toLowerCase())).toBe(true);
    // Attio (State mode) lists its figures too, so a Metric with a figure it does not read is flagged.
    const attio = templateFigureNames("attio-forecast");
    expect(attio).toEqual(expect.arrayContaining(["pipeline", "closedwon", "nextbest", "yearlostcyclemedian"]));
    expect(attio.every((n) => n === n.toLowerCase())).toBe(true);
    expect(templateFigureNames("google-sheets")).toEqual([]);
    expect(templateFigureNames("nope")).toEqual([]);
  });

  it("says a figure the template does not read is not ready, and skips the check when no template or no table is known", async () => {
    const { w, sara, a, feedId } = await withFeed();
    const known = templateFigureNames("hubspot-forecast")[0];
    const good = await w.metric(sara, { sources: ["api"] }); const bad = await w.metric(sara, { sources: ["api"] });
    await addFeedToMetric(a, good.id, feedId); await addFeedToMetric(a, bad.id, feedId);
    await setFeedFigure(a, good.id, feedId, known); await setFeedFigure(a, bad.id, feedId, "nothing-like-it");
    await db().from("feed_expected_metrics").insert([good.id, bad.id].map((metric_id) => ({ feed_id: feedId, metric_id, workspace_id: w.id, template_id: "hubspot-forecast" })));
    const by = async () => Object.fromEntries((await checkFeedSetup(a, feedId)).metrics.map((x) => [x.id, x]));
    let r = await by();
    expect(r[good.id].state).toBe("ready");
    expect(r[bad.id].state).toBe("figure_unread");
    expect(r[bad.id].fix).toContain("not one the template reads");
    await db().from("feed_expected_metrics").update({ template_id: "google-sheets" }).eq("feed_id", feedId);
    r = await by();
    expect(r[bad.id].state).toBe("ready");
    await db().from("feed_expected_metrics").update({ template_id: null }).eq("feed_id", feedId);
    expect((await by())[bad.id].state).toBe("ready");
  });
});

describe("what the check says about the schedule and where the numbers are", () => {
  const text = async (a: Parameters<typeof checkFeedSetup>[0], feedId: string) => (await checkFeedSetup(a, feedId)).notes.map((n) => n.text).join("\n");

  it("names the sheet and the tab still missing after a Sheets download, and stops once they are given", async () => {
    const { w, sara, a, feedId } = await withFeed();
    const m = await w.metric(sara, { sources: ["api"] });
    await automationTemplateFor(a, "https://ziffr.example.org", { template: "google-sheets", metrics: [m.id], feed: { id: feedId }, makeKey: false });
    expect(await text(a, feedId)).toMatch(/Not given to Ziffr yet: sheet link or id, tab name/);
    await automationTemplateFor(a, "https://ziffr.example.org", { template: "google-sheets", metrics: [m.id], feed: { id: feedId }, makeKey: false, where: { tab: "Numbers" } });
    expect(await text(a, feedId)).toMatch(/Not given to Ziffr yet: sheet link or id\./);
    await automationTemplateFor(a, "https://ziffr.example.org", { template: "google-sheets", metrics: [m.id], feed: { id: feedId }, makeKey: false, where: { sheet: "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789" } });
    expect(await text(a, feedId)).not.toContain("Not given to Ziffr yet");
    // A Sheets file follows the Feed's schedule, so the note says when it runs.
    expect(await text(a, feedId)).toContain("Its automation should run");
  });

  it("says a template on its own timing does not follow the Feed's schedule", async () => {
    const { w, sara, a, feedId } = await withFeed();
    const m = await w.metric(sara, { sources: ["api"] });
    await automationTemplateFor(a, "https://ziffr.example.org", { template: "stripe", metrics: [m.id], feed: { id: feedId }, makeKey: false });
    const t = await text(a, feedId);
    expect(t).toContain("runs on its own timing");
    expect(t).not.toContain("Its automation should run");
  });
});

describe("what the check says", () => {
  it("says a Feed with a plain Metric and a used key is ready", async () => {
    const { w, sara, a, feedId, keyId } = await withFeed();
    const m = await w.metric(sara, { sources: ["web_form", "api"] });
    await addFeedToMetric(a, m.id, feedId);
    await db().from("access_keys").update({ last_used_at: new Date().toISOString() }).eq("id", keyId);
    const r = await checkFeedSetup(a, feedId);
    expect(r.feed).toMatchObject({ id: feedId, name: "CRM" });
    expect(r.metrics).toHaveLength(1);
    expect(r.metrics[0]).toMatchObject({ id: m.id, state: "ready" });
    expect(r.more).toBe(0);
    expect(r.keys[0]).toMatchObject({ name: "Nightly", state: "active" });
    expect(r.lastCall).not.toBeNull();
    expect(r.notes.some((n) => n.level === "wrong")).toBe(false);
  });

  it("says a key never used means n8n has not reached Ziffr yet", async () => {
    const { a, feedId } = await withFeed();
    const r = await checkFeedSetup(a, feedId);
    expect(r.lastCall).toBeNull();
    expect(r.keys[0].lastUsedAt).toBeNull();
    expect(r.notes.map((n) => n.text)).toContain("Key last used: never. n8n has not reached Ziffr yet. Check the credential and the Ziffr address.");
  });

  it("names a Metric the file was made for but that is not linked, and what to do", async () => {
    const { w, sara, a, feedId } = await withFeed();
    const m = await w.metric(sara, { sources: ["web_form", "api"] });
    await expect_(feedId, m.id, w.id);
    const r = await checkFeedSetup(a, feedId);
    expect(r.metrics[0]).toMatchObject({ id: m.id, state: "not_linked" });
    expect(r.metrics[0].fix).toMatch(/Who submits/);
  });

  it("reports a Metric whose API source is off and a Derived Metric", async () => {
    const { w, sara, a, feedId } = await withFeed();
    const off = await w.metric(sara, { sources: ["web_form"] });
    const derived = await w.metric(sara, { sources: ["api"] });
    await w.patchMetric(derived.id, { formula: "1+1" });
    await w.token(off.id, feedId); await w.token(derived.id, feedId);
    const r = await checkFeedSetup(a, feedId);
    const by = Object.fromEntries(r.metrics.map((x) => [x.id, x.state]));
    expect(by[off.id]).toBe("api_off");
    expect(by[derived.id]).toBe("derived");
  });

  it("reports a figure when one is set, and says a Metric without one falls back to the slug settings", async () => {
    const { w, sara, a, feedId } = await withFeed();
    const one = await w.metric(sara, { sources: ["web_form", "api"] });
    const two = await w.metric(sara, { sources: ["web_form", "api"] });
    await addFeedToMetric(a, one.id, feedId); await addFeedToMetric(a, two.id, feedId);
    await setFeedFigure(a, one.id, feedId, "revenue");
    const r = await checkFeedSetup(a, feedId);
    expect(r.metrics.find((x) => x.id === one.id)?.figure).toBe("revenue");
    expect(r.metrics.find((x) => x.id === two.id)?.figure).toBeNull();
    expect(r.notes.some((n) => /no figure/.test(n.text))).toBe(true);
  });

  it("explains a refused last call kept for 24 hours as a replay, and says what to do", async () => {
    const { a, feedId, keyId } = await withFeed();
    await db().from("feeds").update({ last_call_outcome: "refused" }).eq("person_id", feedId);
    await db().from("access_keys").update({ last_used_at: new Date().toISOString() }).eq("id", keyId);
    await db().from("api_idempotency").insert({ key_id: keyId, idempotency_key: "batch-1", body_hash: "a".repeat(64), status: 422, response: { error: "no" } });
    const r = await checkFeedSetup(a, feedId);
    expect(r.lastCall?.outcome).toBe("refused");
    const wrong = r.notes.find((n) => n.level === "wrong");
    expect(wrong?.text).toMatch(/Idempotency-Key/);
    expect(wrong?.text).toMatch(/24 hours/);
  });

  it("counts a Metric the person may not change in `more`, never naming it", async () => {
    const { w, sara, a, feedId } = await withFeed();
    const ben = await w.person("member");
    const theirs = await w.metric(ben, { name: "Ben's secret Metric", sources: ["web_form", "api"] });
    await w.token(theirs.id, feedId);
    const r = await checkFeedSetup(a, feedId);
    expect(r.more).toBe(1);
    expect(r.metrics).toEqual([]);
    expect(JSON.stringify(r)).not.toContain("Ben's secret Metric");
    void sara;
  });

  it("holds no secret, hash or value, whatever is on the Feed", async () => {
    const { w, sara, a, feedId, secret } = await withFeed();
    const m = await w.metric(sara, { sources: ["web_form", "api"] });
    await addFeedToMetric(a, m.id, feedId);
    const r = await checkFeedSetup(a, feedId, { key: secret });
    const text = JSON.stringify(r);
    expect(text).not.toContain(secret);
    expect(text).not.toContain(secret.slice(-43));
    expect(text).not.toMatch(/secret_hash|123456789/);
    expect(text).not.toMatch(/[0-9a-f]{64}/);
  });
});

describe("who may run it", () => {
  it("is for Owners and Admins only, never a Member, a Guest, a key, a Feed or the demo, and not another Workspace's Feed", async () => {
    const { w, sara, a, feedId } = await withFeed();
    const adam = await w.person("admin"); const ben = await w.person("member"); const gus = await w.person("guest");
    await expect(checkFeedSetup(w.actor(adam, "admin"), feedId)).resolves.toBeTruthy();
    await expect(checkFeedSetup(w.actor(ben, "member"), feedId)).rejects.toThrow(Forbidden);
    await expect(checkFeedSetup(w.actor(gus, "guest"), feedId)).rejects.toThrow(Forbidden);
    await expect(checkFeedSetup({ ...a, key: { id: "1", scopes: ["metrics:read"] } } as never, feedId)).rejects.toThrow(Forbidden);
    await expect(checkFeedSetup({ feedId, workspaceId: w.id, feed: true, key: { id: "1", scopes: [] } } as never, feedId)).rejects.toThrow();
    await expect(checkFeedSetup({ personId: sara, workspaceId: DEMO_WORKSPACE_ID, role: "owner" }, feedId)).rejects.toThrow(Forbidden);
    const other = await ws(); const olga = await other.person("owner");
    await expect(checkFeedSetup(other.actor(olga), feedId)).rejects.toThrow(Forbidden);
    await expect(checkFeedSetup(a, "00000000-0000-0000-0000-000000000000")).rejects.toThrow(Forbidden);
  });

  it("writes an audit event with the Feed id only", async () => {
    const { w, a, feedId, secret } = await withFeed();
    await checkFeedSetup(a, feedId, { key: secret });
    const events = await opened("audit_events", w.id, (await db().from("audit_events").select("id, kind, object_id, object_name, details").eq("workspace_id", w.id).eq("kind", "feed.check_run")).data);
    expect(events).toHaveLength(1);
    expect(events[0].object_id).toBe(feedId);
    expect(JSON.stringify(events[0])).not.toContain(secret);
    expect(JSON.stringify(events[0])).not.toContain("CRM");
  });
});

describe("a pasted Feed Key", () => {
  it("is told apart: this Feed's valid key, revoked, ended, and anything else", async () => {
    const { a, feedId, keyId, secret } = await withFeed();
    const ok = await checkFeedSetup(a, feedId, { key: secret });
    expect(ok.pastedKey).toMatchObject({ answer: "matches", name: "Nightly" });
    const { id: k2, secret: s2 } = await createFeedKey(a, feedId, { name: "Old", expiresOn: inDays(30) });
    await revokeFeedKey(a, k2);
    expect((await checkFeedSetup(a, feedId, { key: s2 })).pastedKey).toEqual({ answer: "revoked" });
    const { id: k3, secret: s3 } = await createFeedKey(a, feedId, { name: "Gone", expiresOn: inDays(30) });
    await db().from("access_keys").update({ expires_on: inDays(-1) }).eq("id", k3);
    expect((await checkFeedSetup(a, feedId, { key: s3 })).pastedKey).toEqual({ answer: "ended" });
    expect((await checkFeedSetup(a, feedId, { key: `${secret.slice(0, -1)}${secret.endsWith("A") ? "B" : "A"}` })).pastedKey).toEqual({ answer: "unknown" });
    expect((await checkFeedSetup(a, feedId, { key: "not a key" })).pastedKey).toEqual({ answer: "unknown" });
    void keyId;
  });

  it("gives the same answer for another Feed's key as for a mistyped one, and never reveals which Feed it is", async () => {
    const { w, a, feedId } = await withFeed();
    const { id: feed2 } = await createFeed(a, "Other");
    const { secret: other } = await createFeedKey(a, feed2, { name: "Other key", expiresOn: inDays(30) });
    const r = await checkFeedSetup(a, feedId, { key: other });
    expect(r.pastedKey).toEqual({ answer: "unknown" });
    expect(JSON.stringify(r)).not.toContain("Other");
    void w;
  });

  it("is kept nowhere: no audit event, no stored row, no log line, no error text", async () => {
    const { w, a, feedId } = await withFeed();
    const { secret: other } = await createFeedKey(a, feedId, { name: "Second", expiresOn: inDays(30) });
    const logs = [vi.spyOn(console, "log"), vi.spyOn(console, "error"), vi.spyOn(console, "warn")];
    await checkFeedSetup(a, feedId, { key: other });
    const bad = `zk_${"a".repeat(12)}_${"B".repeat(43)}`;
    await checkFeedSetup(a, feedId, { key: bad });
    for (let i = 0; i < WRONG_KEYS_PER_PERSON_PER_HOUR; i++) await checkFeedSetup(a, feedId, { key: bad }).catch((e) => { expect(String(e.message)).not.toContain(bad); });
    for (const l of logs) expect(JSON.stringify(l.mock.calls)).not.toContain(bad);
    const dump = JSON.stringify([
      (await db().from("audit_events").select("*").eq("workspace_id", w.id)).data,
      (await db().from("feed_check_calls").select("*").eq("workspace_id", w.id)).data,
    ]);
    expect(dump).not.toContain(bad);
    expect(dump).not.toContain(other);
  });
});

describe("limits", () => {
  it("allows 30 checks a minute per person and then says how long to wait", async () => {
    const { w, sara, a, feedId } = await withFeed();
    await db().from("feed_check_calls").insert(Array.from({ length: FEED_CHECKS_PER_MINUTE }, () => ({ workspace_id: w.id, person_id: sara, kind: "check" })));
    await expect(checkFeedSetup(a, feedId)).rejects.toThrow(FeedCheckSlowDown);
    const adam = await w.person("admin");
    await expect(checkFeedSetup(w.actor(adam, "admin"), feedId)).resolves.toBeTruthy();
  });

  it("counts wrong keys per person and then refuses further wrong keys, but still runs the check without a key", async () => {
    const { w, sara, a, feedId, secret } = await withFeed();
    await db().from("feed_check_calls").insert(Array.from({ length: WRONG_KEYS_PER_PERSON_PER_HOUR }, () => ({ workspace_id: w.id, person_id: sara, kind: "wrong" })));
    await expect(checkFeedSetup(a, feedId, { key: secret })).rejects.toThrow(FeedCheckSlowDown);
    await expect(checkFeedSetup(a, feedId)).resolves.toBeTruthy();
  });

  it("counts wrong keys that run at the same time, against both limits", async () => {
    const { w, a, feedId } = await withFeed();
    const wrong = () => checkFeedSetup(a, feedId, { key: `zk_${"c".repeat(12)}_${"D".repeat(43)}` }).then(() => "ok", (e) => (e instanceof FeedCheckSlowDown ? "slow" : String(e)));
    const out = await Promise.all(Array.from({ length: WRONG_KEYS_PER_PERSON_PER_HOUR + 5 }, wrong));
    expect(out.filter((x) => x === "ok")).toHaveLength(WRONG_KEYS_PER_PERSON_PER_HOUR);
    expect(out.filter((x) => x === "slow")).toHaveLength(5);
    const n = (await db().from("feed_check_calls").select("id", { count: "exact", head: true }).eq("workspace_id", w.id).eq("kind", "wrong")).count;
    expect(n).toBe(WRONG_KEYS_PER_PERSON_PER_HOUR);
  });

  it("stops wrong keys of many people at the Workspace limit", async () => {
    const { w, a, feedId } = await withFeed();
    const per = WRONG_KEYS_PER_PERSON_PER_HOUR;
    for (let i = 0; i < Math.ceil(WRONG_KEYS_PER_WORKSPACE_PER_HOUR / per); i++) {
      const p = await w.person("admin");
      await db().from("feed_check_calls").insert(Array.from({ length: per }, () => ({ workspace_id: w.id, person_id: p, kind: "wrong" })));
    }
    await expect(checkFeedSetup(a, feedId, { key: `zk_${"c".repeat(12)}_${"D".repeat(43)}` })).rejects.toThrow(FeedCheckSlowDown);
  });

  it("notes a wrong key and does not note a right one", async () => {
    const { w, a, feedId, secret } = await withFeed();
    const count = async () => (await db().from("feed_check_calls").select("id", { count: "exact", head: true }).eq("workspace_id", w.id).eq("kind", "wrong")).count;
    await checkFeedSetup(a, feedId, { key: secret });
    expect(await count()).toBe(0);
    await checkFeedSetup(a, feedId, { key: `zk_${"c".repeat(12)}_${"D".repeat(43)}` });
    expect(await count()).toBe(1);
  });
});
