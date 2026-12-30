// The consent form's answer for a person with no Workspace (spec 0134, ticket #3605): what reaches the core and where
// the browser goes. The core's own checks are tested against the database.
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ approve: vi.fn(), deny: vi.fn(), redirect: vi.fn(), enabled: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
vi.mock("@/lib/viewer", () => ({ viewerId: async () => "me", actorIn: vi.fn() }));
vi.mock("@/lib/remote-mcp", () => ({ remoteMcpEnabled: m.enabled }));
vi.mock("@ziffr/core/assistant-connections", () => ({ approveFirstConnection: m.approve, denyConnection: m.deny, approveConnection: vi.fn(), MAX_CONNECTION_WORKSPACES: 10, OAuthError: class extends Error {} }));

import { answerConsent } from "./actions";

const request = { client_id: "zc_x", state: "s" };
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ request: JSON.stringify(request), first_workspace: "1", new_scopes: "metrics:read values:submit", ends_on: "2030-01-01", answer: "allow", ...fields })) f.set(k, v);
  return f;
};
beforeEach(() => {
  vi.resetAllMocks();
  m.enabled.mockReturnValue(true);
  m.approve.mockResolvedValue({ redirect: "https://assistant.example.test/cb?code=1", connectionId: "c" });
  m.deny.mockResolvedValue("https://assistant.example.test/cb?error=access_denied");
});

describe("the consent answer with no Workspace", () => {
  it("passes the signed-in person, the tick and the chosen permissions, then goes back to the assistant", async () => {
    await answerConsent({ error: null }, form({ create: "on" }));
    expect(m.approve).toHaveBeenCalledWith("me", request, { create: true, newWorkspaceScopes: ["metrics:read", "values:submit"], endsOn: "2030-01-01" });
    expect(m.redirect).toHaveBeenCalledWith("https://assistant.example.test/cb?code=1");
  });

  it("says why when the core refuses, and goes nowhere", async () => {
    m.approve.mockRejectedValue(new Error("Tick it."));
    expect(await answerConsent({ error: null }, form({}))).toEqual({ error: "Tick it." });
    expect(m.approve).toHaveBeenCalledWith("me", request, expect.objectContaining({ create: false }));
    expect(m.redirect).not.toHaveBeenCalled();
  });

  it("stores nothing on Cancel, and nothing where assistants cannot connect", async () => {
    await answerConsent({ error: null }, form({ answer: "deny" }));
    expect(m.redirect).toHaveBeenCalledWith("https://assistant.example.test/cb?error=access_denied");
    m.enabled.mockReturnValue(false);
    expect((await answerConsent({ error: null }, form({ create: "on" }))).error).toContain("cannot connect");
    expect(m.approve).not.toHaveBeenCalled();
  });
});
