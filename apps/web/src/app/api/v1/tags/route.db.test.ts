// Renaming and merging Tags through the API (spec 0082, ticket #1734): POST /tags/rename and /tags/merge with the scope
// tags:write, for a program's key of an Owner or Admin, for Tags the creator sees; what they do not see is not found.
import { afterEach, describe, expect, it } from "vitest";
import { createAccessKey } from "@ziffr/core/access-keys";
import { addMetricTags } from "@ziffr/core/tags";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { forgetWorkspaceKey } from "@ziffr/core/workspace-keys";
import { GET as list } from "./route";
import { POST as rename } from "./rename/route";
import { POST as merge } from "./merge/route";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const post = (route: typeof rename, path: string, key: string, body: unknown) =>
  route(new Request(`http://ziffr.test/api/v1/tags/${path}`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) }), undefined as never);
const names = async (key: string) => ((await (await list(new Request("http://ziffr.test/api/v1/tags", { headers: { authorization: `Bearer ${key}` } }), undefined as never)).json()).items as { name: string }[]).map((t) => t.name).sort();

describe("renaming and merging Tags through the API", () => {
  it("needs tags:write and an Owner or Admin, finds only Tags the creator sees, and answers in words", async () => {
    process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 40).toString("base64");
    const w = await workspace("Tag routes"); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const sara = await w.person("owner"); const adam = await w.person("admin");
    const hidden = await w.metric(sara, { name: "Payroll" });
    const mine = await w.metric(adam, { name: "Visits" });
    await addMetricTags(w.actor(sara, "owner"), hidden.id, ["Secret"]);
    await addMetricTags(w.actor(adam, "admin"), mine.id, ["Alpha", "Beta"]);
    const make = async (scopes: string[]) => (await createAccessKey(w.actor(adam, "admin"), { name: "Tidy", scopes: scopes as never, expiresOn: inDays(30) })).secret;
    const reader = await make(["metrics:read"]);
    const key = await make(["metrics:read", "tags:write"]);

    expect((await post(rename, "rename", reader, { name: "Alpha", new_name: "Gamma" })).status).toBe(403);
    expect((await post(rename, "rename", key, { name: "Secret", new_name: "Open" })).status).toBe(404);
    expect((await post(rename, "rename", key, { name: "Nothing", new_name: "Open" })).status).toBe(404);
    expect((await post(rename, "rename", key, { name: "Alpha" })).status).toBe(400);
    expect((await post(rename, "rename", key, { name: "Alpha", new_name: "Beta" })).status).toBe(422);
    const ok = await post(rename, "rename", key, { name: "alpha", new_name: "Gamma" });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ name: "Gamma" });
    expect(await names(key)).toEqual(["Beta", "Gamma"]);

    expect((await post(merge, "merge", reader, { from: "Gamma", into: "Beta" })).status).toBe(403);
    expect((await post(merge, "merge", key, { from: "Gamma", into: "Secret" })).status).toBe(404);
    expect((await post(merge, "merge", key, { from: "Gamma", into: "gamma" })).status).toBe(422);
    const merged = await post(merge, "merge", key, { from: "Gamma", into: "Beta" });
    expect(merged.status).toBe(200);
    expect(await merged.json()).toEqual({ from: "Gamma", into: "Beta", metrics: 1 });
    expect(await names(key)).toEqual(["Beta"]);
  });
});
