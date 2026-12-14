// POST /api/jobs/showcase over HTTP: only with the job secret and only where Showcases are on; a wrong secret and a switched-off
// service give the same bare 404, and the step itself stands in (it is tested in the core, showcase-job.db.test.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const answer = { ran: true, kind: "apply", state: "running", done: 1, total: 4, step: "Built Workspace 1 of 3" };
vi.mock("@ziffr/core/showcase-job", () => ({ showcaseJobTick: vi.fn(async () => answer) }));
vi.mock("@ziffr/core/showcase-expiry", () => ({ showcaseScheduleTick: vi.fn(async () => ({ expired: 0, reset: 0, skipped: 0, attention: 0 })) }));
vi.mock("@ziffr/core/showcase-switch", () => ({ showcasesAreOn: vi.fn(async () => true) }));
import { showcaseJobTick } from "@ziffr/core/showcase-job";
import { showcasesAreOn } from "@ziffr/core/showcase-switch";
import { POST } from "./route";

const SECRET = "s".repeat(40);
const call = (auth?: string) => POST(new Request("http://ziffr.test/api/jobs/showcase", { method: "POST", headers: auth ? { authorization: auth } : {} }));
let saved: string | undefined;
beforeEach(() => { saved = process.env.ZIFFR_JOB_SECRET; process.env.ZIFFR_JOB_SECRET = SECRET; vi.mocked(showcaseJobTick).mockClear(); vi.mocked(showcasesAreOn).mockResolvedValue(true); });
afterEach(() => { if (saved === undefined) delete process.env.ZIFFR_JOB_SECRET; else process.env.ZIFFR_JOB_SECRET = saved; });

describe("POST /api/jobs/showcase", () => {
  it("answers a bare 404 without the secret or with a wrong one, and does nothing", async () => {
    for (const auth of [undefined, "Bearer wrong", `Bearer ${SECRET}x`, SECRET]) {
      const res = await call(auth);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("");
    }
    expect(showcaseJobTick).not.toHaveBeenCalled();
  });
  it("answers the same bare 404 with the right secret where Showcases are off", async () => {
    vi.mocked(showcasesAreOn).mockResolvedValue(false);
    const off = await call(`Bearer ${SECRET}`);
    const wrong = await call("Bearer wrong");
    expect(off.status).toBe(wrong.status);
    expect([...off.headers.entries()]).toEqual([...wrong.headers.entries()]);
    expect(await off.text()).toBe(await wrong.text());
    expect(showcaseJobTick).not.toHaveBeenCalled();
  });
  it("runs one step with the secret and answers counts and words only", async () => {
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(answer);
    expect(showcaseJobTick).toHaveBeenCalledOnce();
  });
});
