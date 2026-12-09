// GET /api/v1/idempotency/{key} over HTTP (ticket #2370; GLOSSARY: Access Key): the status of the key's own call, the
// same 404 for an unknown key and another key's, and the two 409 codes of a repeated Idempotency-Key.
import { afterEach, describe, expect, it } from "vitest";
import { createAccessKey } from "@ziffr/core/access-keys";
import { changeRows, workspace } from "@ziffr/core/test/db-fixtures";
import { POST } from "../../metrics/[slug]/observations/route";
import { GET } from "./route";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ben = await w.person("member");
  const m = await w.metric(ben, { submission_rule: "overwrite" }); await w.token(m.id, ben);
  const keyOf = async (name: string) => createAccessKey(w.actor(ben, "member"), { name, scopes: ["metrics:read", "values:submit"], expiresOn: inDays(30) });
  const mine = await keyOf("Mine"), other = await keyOf("Other");
  const post = (secret: string, value: number, key: string) => POST(new Request(`http://ziffr.test/api/v1/metrics/${m.slug}/observations`, {
    method: "POST", body: JSON.stringify({ value }), headers: { authorization: `Bearer ${secret}`, "content-type": "application/json", "idempotency-key": key },
  }), { params: Promise.resolve({ slug: m.slug }) });
  const ask = (secret: string, key: string) => GET(new Request(`http://ziffr.test/api/v1/idempotency/${encodeURIComponent(key)}`, { headers: { authorization: `Bearer ${secret}` } }), { params: Promise.resolve({ key }) });
  return { mine, other, post, ask };
}

describe("GET /api/v1/idempotency/{key}", () => {
  it("answers done with the stored answer, and the same 404 for another key's key and an unknown one", async () => {
    const { mine, other, post, ask } = await setup();
    expect((await post(mine.secret, 5, "run-1")).status).toBe(201);
    const res = await ask(mine.secret, "run-1");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ state: "done", items_total: 1, items_done: 1, results: [{ status: "recorded", value: 5 }] });
    const theirs = await ask(other.secret, "run-1"), unknown = await ask(mine.secret, "never-sent");
    expect([theirs.status, unknown.status]).toEqual([404, 404]);
    expect(await theirs.json()).toEqual(await unknown.json());
    expect((await ask("zk_wrong", "run-1")).status).toBe(401);
  });

  it("tells a repeat with another body (idempotency_conflict) from one that still runs (in_progress, with Retry-After)", async () => {
    const { mine, post, ask } = await setup();
    await post(mine.secret, 5, "run-2");
    const other = await post(mine.secret, 6, "run-2");
    expect(other.status).toBe(409);
    expect((await other.json()).error.code).toBe("idempotency_conflict");
    // A call that has not answered: the row without a status.
    await changeRows("api_idempotency", { idempotency_key: "run-2" }, { status: null, response: null });
    const still = await post(mine.secret, 5, "run-2");
    expect(still.status).toBe(409);
    expect(still.headers.get("retry-after")).toBe("5");
    expect((await still.json()).error).toMatchObject({ code: "in_progress", items_done: 0 });
    expect(await (await ask(mine.secret, "run-2")).json()).toMatchObject({ state: "running", items_total: 1, items_done: 0, results: [] });
  });
});
