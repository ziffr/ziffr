// GET /api/v1/workspace over HTTP (spec 0017; GLOSSARY: Fiscal Year): any person's key that may read metrics reads
// the year start; a Feed Key reads it in GET /feed instead.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAccessKey } from "@ziffr/core/access-keys";
import { setRole } from "@ziffr/core/invitations";
import { setYearStart } from "@ziffr/core/fiscal-year";
import { setQuickAdd, workspaceName } from "@ziffr/core/workspace-settings";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { setHoldWhatGoesOut } from "@ziffr/core/held-sending-settings";
import { idempotencyStatus } from "@ziffr/core/api-submissions";
import type { KeyActor } from "@ziffr/core/actor";
import { runFromMcp } from "@/lib/mcp-context";
import { GET, PATCH } from "./route";

// The real setters, except that one test makes one save fail after the checks.
vi.mock("@ziffr/core/workspace-settings", async (original) => {
  const real = await original<typeof import("@ziffr/core/workspace-settings")>();
  return { ...real, setQuickAdd: vi.fn(real.setQuickAdd) };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const get = (secret: string) => GET(new Request("http://ziffr.test/api/v1/workspace", { headers: { authorization: `Bearer ${secret}` } }), {} as never);

describe("GET /api/v1/workspace", () => {
  it("answers the month the year starts in, for a key that may read metrics", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const ben = await w.person("member");
    const { secret } = await createAccessKey(w.actor(ben, "member"), { name: "Read", scopes: ["metrics:read"], expiresOn: inDays(30) });
    expect(await (await get(secret)).json()).toMatchObject({ id: w.id, name: expect.any(String), year_start_month: 1, number_style: "1,234.5", time_zone: "UTC", run_hour: 8, week_start: "monday", reached_by: ["email"] });
    await setYearStart(w.actor(sara), 4);
    const res = await get(secret);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ year_start_month: 4, number_style: "1,234.5" });
    const { secret: submitOnly } = await createAccessKey(w.actor(ben, "member"), { name: "Submit", scopes: ["values:submit"], expiresOn: inDays(30) });
    expect((await get(submitOnly)).status).toBe(403);
  });
  it("names the key's own Workspace, with the settings groups its creator sees", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const ben = await w.person("member");
    const { secret } = await createAccessKey(w.actor(ben, "member"), { name: "Read", scopes: ["metrics:read"], expiresOn: inDays(30) });
    expect(await (await get(secret)).json()).toMatchObject({ id: w.id, name: await workspaceName(w.actor(ben, "member")), app_look: null, settings: { attainment_method: expect.any(String) }, admin_settings: null, owner_settings: null });
  });
});

const patch = (secret: string, body: unknown, idem?: string) => PATCH(new Request("http://ziffr.test/api/v1/workspace", {
  method: "PATCH", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json", ...(idem ? { "idempotency-key": idem } : {}) }, body: JSON.stringify(body),
}), {} as never);

describe("PATCH /api/v1/workspace", () => {
  it("changes settings for an Owner's key, once per Idempotency-Key, and refuses unknown fields and other scopes", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const { secret } = await createAccessKey(w.actor(sara), { name: "Settings", scopes: ["workspace:write"], expiresOn: inDays(30) });
    const res = await patch(secret, { name: "Renamed", quick_add: false }, "settings-1");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ name: "Renamed", settings: { quick_add: false } });
    expect((await patch(secret, { name: "Renamed", quick_add: false }, "settings-1")).headers.get("idempotent-replayed")).toBe("true");
    expect((await patch(secret, { name: "Other" }, "settings-1")).status).toBe(409);
    for (const bad of [{ plan: "business" }, { profile: { owner: "x" } }]) expect((await patch(secret, bad)).status).toBe(400);
    for (const bad of [{}, { name: "New", time_zone: "Not/AZone" }]) expect((await patch(secret, bad)).status).toBe(422);
    expect(await workspaceName(w.actor(sara))).toBe("Renamed");
    const { secret: reader } = await createAccessKey(w.actor(sara), { name: "Read", scopes: ["metrics:read"], expiresOn: inDays(30) });
    expect((await patch(reader, { name: "Nope" })).status).toBe(403);
  });
  it("answers a repeat with what the creator sees now, and not at all once they may not change settings", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const ada = await w.person("owner");
    const { secret } = await createAccessKey(w.actor(ada, "owner"), { name: "Settings", scopes: ["workspace:write"], expiresOn: inDays(30) });
    expect(await (await patch(secret, { quick_add: false }, "once")).json()).toMatchObject({ owner_settings: expect.any(Object) });
    await setRole(w.actor(sara), ada, "admin");
    expect(await (await patch(secret, { quick_add: false }, "once")).json()).toMatchObject({ owner_settings: null });
    await setRole(w.actor(sara), ada, "member");
    expect((await patch(secret, { quick_add: false }, "once")).status).toBe(403);
  });
  it("answers 403 where an Admin's key sends an Owner's setting", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const ada = await w.person("admin");
    const { secret } = await createAccessKey(w.actor(ada, "admin"), { name: "Settings", scopes: ["workspace:write"], expiresOn: inDays(30) });
    expect((await patch(secret, { accepts_offers: true })).status).toBe(403);
    expect((await patch(secret, { quick_add: false })).status).toBe(200);
  });
  it("answers ending the hold with what would be sent and a token, and ends it when the token comes back", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    await setHoldWhatGoesOut(w.actor(sara), true);
    const { secret } = await createAccessKey(w.actor(sara), { name: "Settings", scopes: ["workspace:write"], expiresOn: inDays(30) });
    const res = await patch(secret, { holds_what_goes_out: false }, "hold");
    expect(res.status).toBe(422);
    const { error } = await res.json();
    expect(error).toMatchObject({ code: "unprocessable", would_be_sent: expect.any(Array), confirm_token: expect.any(String) });
    expect((await patch(secret, { holds_what_goes_out: false }, "hold")).headers.get("idempotent-replayed")).toBeNull();
    expect(await (await patch(secret, { holds_what_goes_out: false, confirm_token: error.confirm_token })).json()).toMatchObject({ settings: { holds_what_goes_out: false } });
  });
  it("limits a call through the remote MCP Server to the assistant's fields, also with a program's key", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const { secret } = await createAccessKey(w.actor(sara), { name: "Settings", scopes: ["workspace:write"], expiresOn: inDays(30) });
    expect((await runFromMcp(() => patch(secret, { quick_add: false }))).status).toBe(403);
    expect((await runFromMcp(() => patch(secret, { name: "Renamed" }))).status).toBe(200);
    expect((await patch(secret, { quick_add: false })).status).toBe(200);
  });
  it("keeps no settings under an Idempotency-Key", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const { id, secret } = await createAccessKey(w.actor(sara), { name: "Settings", scopes: ["workspace:write"], expiresOn: inDays(30) });
    expect((await patch(secret, { quick_add: false }, "kept")).status).toBe(200);
    const actor = { ...w.actor(sara), key: { id: String(id), name: "Settings", scopes: ["workspace:write"] } } as KeyActor;
    expect((await idempotencyStatus(actor, "kept"))!.results).toEqual([{ saved: true }]);
  });
  it("answers 500 when a save fails after the checks, and tries again on a repeat", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const { secret } = await createAccessKey(w.actor(sara), { name: "Settings", scopes: ["workspace:write"], expiresOn: inDays(30) });
    const real = vi.mocked(setQuickAdd).getMockImplementation()!;
    vi.mocked(setQuickAdd).mockImplementation(async (actor, value) => {
      if (!actor.checkOnly) throw new Error("the database is away");
      return real(actor, value);
    });
    const res = await patch(secret, { name: "Renamed", quick_add: false }, "broken");
    expect(res.status).toBe(500);
    expect((await res.json()).error.message).toContain("some of these settings may be saved");
    vi.mocked(setQuickAdd).mockImplementation(real);
    const again = await patch(secret, { name: "Renamed", quick_add: false }, "broken");
    expect(again.status).toBe(200);
    expect(again.headers.get("idempotent-replayed")).toBeNull();
  });
});
