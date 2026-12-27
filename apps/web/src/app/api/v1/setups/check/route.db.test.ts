// POST /api/v1/setups/check over HTTP (spec 0135; GLOSSARY: Set-up File, Access Key): key sign-in, scope, role and the
// answer's shape. What is checked is proven in the core's setup-check.db.test.ts.
import { afterEach, describe, expect, it } from "vitest";
import { createAccessKey } from "@ziffr/core/access-keys";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { POST } from "./route";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const call = (body: unknown, key?: string) => POST(new Request("http://ziffr.test/api/v1/setups/check", {
  method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
}), undefined);

async function keyOf(role: "owner" | "member") {
  const w = await workspace(); cleanups.push(w.cleanup);
  const person = await w.person(role);
  const { secret } = await createAccessKey(w.actor(person, role), { name: "Assistant", scopes: ["metrics:read"], expiresOn: inDays(30) });
  return secret;
}

describe("POST /api/v1/setups/check", () => {
  it("answers an Owner's key and refuses a Member's and none", async () => {
    const file = { format: "ziffr.setup/1", metrics: [{ key: "visits", name: "Visits" }], plan: true };
    expect((await call({ file })).status).toBe(401);
    expect((await call({ file }, await keyOf("member"))).status).toBe(403);
    const key = await keyOf("owner");
    const res = await call({ file }, key);
    expect(res.status).toBe(200);
    expect((await res.json()).problems.map((p: { path: string }) => p.path)).toEqual(["plan"]);
    const fine = await (await call({ file: { format: "ziffr.setup/1", metrics: file.metrics } }, key)).json();
    expect(fine).toMatchObject({ ok: true, will_make: [{ kind: "metric", name: "Visits" }] });
    expect((await call({ file: "text" }, key)).status).toBe(400);
  });
});
