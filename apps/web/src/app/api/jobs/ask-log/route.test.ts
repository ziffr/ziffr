// POST /api/jobs/ask-log over HTTP: only with the job secret. What the job deletes is tested in the core (ask-log-retention.db.test.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@ziffr/core/ask-log-retention", () => ({ purgeAskLog: vi.fn(async () => 3) }));
import { purgeAskLog } from "@ziffr/core/ask-log-retention";
import { POST } from "./route";

const SECRET = "s".repeat(40);
const call = (auth?: string) => POST(new Request("http://ziffr.test/api/jobs/ask-log", { method: "POST", headers: auth ? { authorization: auth } : {} }));
let saved: string | undefined;
beforeEach(() => { saved = process.env.ZIFFR_JOB_SECRET; process.env.ZIFFR_JOB_SECRET = SECRET; vi.mocked(purgeAskLog).mockClear(); });
afterEach(() => { if (saved === undefined) delete process.env.ZIFFR_JOB_SECRET; else process.env.ZIFFR_JOB_SECRET = saved; });

describe("POST /api/jobs/ask-log", () => {
  it("answers 404 without the secret, with a wrong one, or with no secret set up, and deletes nothing", async () => {
    for (const auth of [undefined, "Bearer wrong", `Bearer ${SECRET}x`, SECRET]) expect((await call(auth)).status).toBe(404);
    delete process.env.ZIFFR_JOB_SECRET;
    expect((await call(`Bearer ${SECRET}`)).status).toBe(404);
    expect(purgeAskLog).not.toHaveBeenCalled();
  });
  it("runs with the secret and answers a count only", async () => {
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: 3 });
  });
  it("says so with a 500 when the log cannot be cleared", async () => {
    vi.mocked(purgeAskLog).mockRejectedValueOnce(new Error("The log could not be cleared."));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    log.mockRestore();
  });
});
