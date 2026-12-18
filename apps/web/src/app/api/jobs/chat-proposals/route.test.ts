// POST /api/jobs/chat-proposals over HTTP: only with the job secret. What the job ends is tested in the core (chat-proposals.db.test.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@ziffr/core/chat-proposal-expiry", () => ({ expireChatProposals: vi.fn(async () => ({ ended: 2, deleted: 1 })) }));
import { expireChatProposals } from "@ziffr/core/chat-proposal-expiry";
import { POST } from "./route";

const SECRET = "s".repeat(40);
const call = (auth?: string) => POST(new Request("http://ziffr.test/api/jobs/chat-proposals", { method: "POST", headers: auth ? { authorization: auth } : {} }));
let saved: string | undefined;
beforeEach(() => { saved = process.env.ZIFFR_JOB_SECRET; process.env.ZIFFR_JOB_SECRET = SECRET; vi.mocked(expireChatProposals).mockClear(); });
afterEach(() => { if (saved === undefined) delete process.env.ZIFFR_JOB_SECRET; else process.env.ZIFFR_JOB_SECRET = saved; });

describe("POST /api/jobs/chat-proposals", () => {
  it("answers 404 without the secret, with a wrong one, or with no secret set up, and ends nothing", async () => {
    for (const auth of [undefined, "Bearer wrong", `Bearer ${SECRET}x`, SECRET]) expect((await call(auth)).status).toBe(404);
    delete process.env.ZIFFR_JOB_SECRET;
    expect((await call(`Bearer ${SECRET}`)).status).toBe(404);
    expect(expireChatProposals).not.toHaveBeenCalled();
  });
  it("runs with the secret and answers counts only", async () => {
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ended: 2, deleted: 1 });
  });
  it("says so with a 500 when it cannot run", async () => {
    vi.mocked(expireChatProposals).mockRejectedValueOnce(new Error("Chat Proposals could not be cleared."));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    log.mockRestore();
  });
});
