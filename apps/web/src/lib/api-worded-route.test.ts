// The API's words for the core's refusals (spec 0142; GLOSSARY: Access Key): 422 for a refusal, 403 for a role, 404 for what is not seen.
import { describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "@ziffr/core/actor";

vi.mock("@ziffr/core/access-keys", () => ({ actorForSecret: async () => ({ personId: "p", workspaceId: "w", role: "owner", key: { id: "1", scopes: ["workspace:write"] } }) }));
vi.mock("@ziffr/core/assistant-connections", () => ({ actorForAssistantToken: async () => null }));
vi.mock("@ziffr/core/access-log", () => ({ admitCall: async () => ({ ok: true }), recordCall: async () => {} }));
vi.mock("@ziffr/core/usage-calls", () => ({ callKind: () => "api", countCall: () => {} }));

const { wordedRoute } = await import("./api");

const answer = async (e: unknown) => {
  const res = await wordedRoute("workspace:write", async () => { throw e; })(new Request("http://x/api/v1/themes", { headers: { authorization: "Bearer k" } }), {});
  return [res.status, (await res.json()).error.message];
};

describe("wordedRoute", () => {
  it("answers the core's refusals in their words", async () => {
    expect(await answer(new Refused("No."))).toEqual([422, "No."]);
    expect(await answer(new Forbidden("Only Owners."))).toEqual([403, "Only Owners."]);
    expect(await answer(new Forbidden())).toEqual([404, "Not found."]);
  });
});
