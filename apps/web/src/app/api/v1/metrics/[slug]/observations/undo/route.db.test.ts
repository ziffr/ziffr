// POST /api/v1/metrics/{slug}/observations/undo against the real database (ticket #1521; GLOSSARY: Undo): the answer a
// key gets, with and without "read metrics", what is refused, and Idempotency-Keys.
import { afterEach, describe, expect, it } from "vitest";
import { createAccessKey } from "@ziffr/core/access-keys";
import type { Scope } from "@ziffr/core/actor";
import { UNDO_REFUSALS } from "@ziffr/core/undo-value";
import { valuesOf, workspace } from "@ziffr/core/test/db-fixtures";
import { POST as submit } from "../route";
import { POST } from "./route";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

/** A workspace where Ann submits one Metric (keeping both values), and a way to make her keys call the two endpoints. */
async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member");
  const m = await w.metric(owner, { submission_rule: "keep_both" });
  await w.token(m.id, ann);
  await w.share(m.id, ann);
  const period = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
  const key = async (scopes: Scope[] = ["values:submit"]) => (await createAccessKey(w.actor(ann, "member"), { name: "Shop export", scopes, expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) })).secret;
  const call = async (handler: typeof POST, secret: string, body: unknown, slug: string, idem?: string) => {
    const res = await handler(new Request(`http://localhost/api/v1/metrics/${slug}/observations${handler === POST ? "/undo" : ""}`, {
      method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json", ...(idem ? { "idempotency-key": idem } : {}) }, body: JSON.stringify(body),
    }), { params: Promise.resolve({ slug }) });
    return { status: res.status, replayed: res.headers.get("idempotent-replayed"), body: await res.json() };
  };
  const send = async (secret: string, value: number) => expect((await call(submit, secret, { value, period }, m.slug)).status).toBe(201);
  const undo = (secret: string, idem?: string, slug = m.slug) => call(POST, secret, { period }, slug, idem);
  const values = async () => (await valuesOf(m.id)).map((v) => v.value);
  return { m, period, key, call, send, undo, values };
}

describe("POST /api/v1/metrics/{slug}/observations/undo", () => {
  it("undoes once, and answers a repeat with the same Idempotency-Key the same way", async () => {
    const t = await setup();
    const secret = await t.key();
    await t.send(secret, 10);
    await t.send(secret, 20);
    const first = await t.undo(secret, "undo-1");
    expect(first).toMatchObject({ status: 200, replayed: null });
    expect(first.body).toEqual({ metric: t.m.slug, period: t.period });
    expect(await t.undo(secret, "undo-1")).toMatchObject({ status: 200, replayed: "true", body: first.body });
    expect(await t.undo(secret)).toMatchObject({ status: 422, body: { error: { code: "unprocessable", message: UNDO_REFUSALS.undone } } });
    expect(await t.values()).toEqual([10]);
  });

  it("tells a key that reads what is left", async () => {
    const t = await setup();
    const secret = await t.key(["values:submit", "metrics:read"]);
    await t.send(secret, 10);
    expect((await t.undo(secret)).body).toEqual({ metric: t.m.slug, period: t.period, empty: true, value: null });
    expect(await t.values()).toEqual([]);
  });

  it("refuses another key's value in words, and answers an unknown Metric as not found", async () => {
    const t = await setup();
    const [sender, other] = [await t.key(), await t.key()];
    await t.send(sender, 10);
    expect(await t.undo(other)).toMatchObject({ status: 422, body: { error: { message: UNDO_REFUSALS.unavailable } } });
    expect((await t.undo(sender, undefined, "no-such-metric")).status).toBe(404);
    expect((await t.call(POST, sender, { period: t.period, recording: 1 }, t.m.slug)).status).toBe(400);
    expect((await t.undo(await t.key(["metrics:read"]))).status).toBe(403);
    expect(await t.values()).toEqual([10]);
  });
});
