// POST /api/jobs/demo-reset over HTTP: only with the job secret, closed to visitors where the demo is not offered, and nothing
// told otherwise. The seed itself is tested in the core (demo-read-only.db.test.ts); here it stands in, as this test is about
// the door.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const resetDemoWorkspace = vi.hoisted(() => vi.fn<(opts?: { onlyWhenNeeded?: boolean; openToVisitors?: boolean }) => Promise<boolean>>(async () => true));
vi.mock("@ziffr/core/demo-reset", () => ({ resetDemoWorkspace }));
import { POST } from "./route";

const SECRET = "s".repeat(40);
const call = (auth?: string) => POST(new Request("http://ziffr.test/api/jobs/demo-reset", { method: "POST", headers: auth ? { authorization: auth } : {} }));
const KEYS = ["ZIFFR_JOB_SECRET", "ZIFFR_DEMO", "ZIFFR_DEMO_ONLY", "ZIFFR_DEMO_CHANGES", "ZIFFR_SHOWCASE_ONLY"] as const;
let saved: Record<string, string | undefined> = {};
beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  process.env.ZIFFR_JOB_SECRET = SECRET;
  delete process.env.ZIFFR_DEMO;
  delete process.env.ZIFFR_DEMO_ONLY;
  delete process.env.ZIFFR_DEMO_CHANGES;
  delete process.env.ZIFFR_SHOWCASE_ONLY;
  resetDemoWorkspace.mockClear();
});
afterEach(() => { for (const k of KEYS) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; });

describe("POST /api/jobs/demo-reset", () => {
  it("answers 404 without the secret or with a wrong one", async () => {
    for (const auth of [undefined, "Bearer wrong", `Bearer ${SECRET}x`, SECRET]) expect((await call(auth)).status).toBe(404);
  });
  it("still seeds the demo where it is not offered, closed to visitors, as the source of Practice Workspaces", async () => {
    process.env.ZIFFR_DEMO = "0";
    process.env.ZIFFR_DEMO_CHANGES = "1";
    expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
    expect(resetDemoWorkspace).toHaveBeenLastCalledWith({ onlyWhenNeeded: false, openToVisitors: false });
  });
  it("answers 404 where only Showcases live and no demo is offered", async () => {
    process.env.ZIFFR_DEMO = "0";
    process.env.ZIFFR_SHOWCASE_ONLY = "1";
    expect((await call(`Bearer ${SECRET}`)).status).toBe(404);
  });
  it("resets the demo, also in a demo-only Ziffr that says ZIFFR_DEMO=0", async () => {
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reset: true });
    process.env.ZIFFR_DEMO = "0";
    process.env.ZIFFR_DEMO_ONLY = "1";
    expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
  });
  it("resets every time as today without the setting, and only when needed with it in a demo-only Ziffr", async () => {
    await call(`Bearer ${SECRET}`);
    expect(resetDemoWorkspace).toHaveBeenLastCalledWith({ onlyWhenNeeded: false, openToVisitors: false });
    process.env.ZIFFR_DEMO_CHANGES = "1";
    await call(`Bearer ${SECRET}`);
    expect(resetDemoWorkspace).toHaveBeenLastCalledWith({ onlyWhenNeeded: false, openToVisitors: false });
    process.env.ZIFFR_DEMO_ONLY = "1";
    await call(`Bearer ${SECRET}`);
    expect(resetDemoWorkspace).toHaveBeenLastCalledWith({ onlyWhenNeeded: true, openToVisitors: true });
  });
});
