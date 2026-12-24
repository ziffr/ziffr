// POST /api/jobs/assistant-proposals over HTTP: only with the job secret. What the job ends is tested in the core (assistant-proposals.db.test.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@ziffr/core/assistant-proposal-expiry", () => ({ expireAssistantProposals: vi.fn(async () => ({ ended: 2, deleted: 1 })) }));
vi.mock("@ziffr/core/assistant-held", () => ({ releaseHeldProposals: vi.fn(async () => ({ sent: 1, refused: 0 })), retryOwedDrops: vi.fn(async () => 0) }));
vi.mock("@ziffr/core/assistant-after-joining", () => ({ sendWhatStillWaits: vi.fn(async () => undefined) }));
import { expireAssistantProposals } from "@ziffr/core/assistant-proposal-expiry";
import { releaseHeldProposals } from "@ziffr/core/assistant-held";
import { POST } from "./route";

const SECRET = "s".repeat(40);
const call = (auth?: string) => POST(new Request("http://ziffr.test/api/jobs/assistant-proposals", { method: "POST", headers: auth ? { authorization: auth } : {} }));
let saved: string | undefined;
beforeEach(() => { saved = process.env.ZIFFR_JOB_SECRET; process.env.ZIFFR_JOB_SECRET = SECRET; vi.mocked(expireAssistantProposals).mockClear(); });
afterEach(() => { if (saved === undefined) delete process.env.ZIFFR_JOB_SECRET; else process.env.ZIFFR_JOB_SECRET = saved; });

describe("POST /api/jobs/assistant-proposals", () => {
  it("answers 404 without the secret, with a wrong one, or with no secret set up, and ends nothing", async () => {
    for (const auth of [undefined, "Bearer wrong", `Bearer ${SECRET}x`, SECRET]) expect((await call(auth)).status).toBe(404);
    delete process.env.ZIFFR_JOB_SECRET;
    expect((await call(`Bearer ${SECRET}`)).status).toBe(404);
    expect(expireAssistantProposals).not.toHaveBeenCalled();
    expect(releaseHeldProposals).not.toHaveBeenCalled();
  });
  it("runs with the secret and answers counts only", async () => {
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 1, refused: 0, ended: 2, deleted: 1 });
  });
  it("says so with a 500 when it cannot run", async () => {
    vi.mocked(expireAssistantProposals).mockRejectedValueOnce(new Error("Assistant Proposals could not be cleared."));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    log.mockRestore();
  });
  it("ends what is past its time even when releasing fails", async () => {
    vi.mocked(releaseHeldProposals).mockRejectedValueOnce(new Error("Held changes could not be read."));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ended: 2, deleted: 1, failed: true });
    expect(expireAssistantProposals).toHaveBeenCalled();
    log.mockRestore();
  });
});
