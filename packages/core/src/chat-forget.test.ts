// Tests "forget this" across a person's Workspaces (spec 0128): the words are only said when every deletion worked, and a blocked person erases silently.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";

const forget = vi.fn();
const held = vi.fn();
vi.mock("./ask-dialog", async (orig) => ({ ...(await orig<typeof import("./ask-dialog")>()), forgetDialog: (...a: unknown[]) => forget(...a) }));
vi.mock("./user-block", async (orig) => ({ ...(await orig<typeof import("./user-block")>()), sendingHeldBack: (...a: unknown[]) => held(...a) }));

import { forgetAmong } from "./chat-route";

const a = (workspaceId: string) => ({ personId: "p1", workspaceId, role: "member" }) as Actor;

beforeEach(() => { forget.mockReset().mockResolvedValue({ turns: 1, log: 1 }); held.mockReset().mockResolvedValue(null); });

describe("forgetAmong", () => {
  it("is null for any other message", async () => {
    expect(await forgetAmong([a("w1")], "slack", "how is revenue")).toBeNull();
    expect(forget).not.toHaveBeenCalled();
  });

  it("forgets in every Workspace and confirms once", async () => {
    const r = await forgetAmong([a("w1"), a("w2")], "telegram", "forget this");
    expect(forget).toHaveBeenCalledTimes(2);
    expect(r?.replies?.[0].text).toContain("Forgotten.");
  });

  it("does not say forgotten when one Workspace failed", async () => {
    forget.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("no"));
    const r = await forgetAmong([a("w1"), a("w2")], "slack", "forget this");
    expect(r?.replies?.[0].text).not.toContain("Forgotten.");
  });

  it("lets a blocked person erase, and says nothing", async () => {
    held.mockResolvedValue("blocked");
    const r = await forgetAmong([a("w1")], "teams", "vergiss das");
    expect(forget).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ replies: null });
  });

  it("treats a failing block check as blocked", async () => {
    held.mockRejectedValue(new Error("down"));
    expect(await forgetAmong([a("w1")], "teams", "forget this")).toEqual({ replies: null });
  });
});
