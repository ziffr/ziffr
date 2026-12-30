// /mcp for an Assistant Connection of a person with no Workspace (spec 0134, ticket #3605): what the route lets through.
// The connection itself and the API's refusal of its token are tested against the database in the core.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({ door: vi.fn(), firstDoor: vi.fn(), propose: vi.fn(), confirm: vi.fn() }));
vi.mock("@ziffr/core/assistant-connections", async (original) => ({ ...(await original<object>()), assistantDoor: core.door, firstWorkspaceDoor: core.firstDoor }));
vi.mock("@ziffr/core/assistant-first-workspace", () => ({ proposeFirstWorkspace: core.propose, confirmFirstWorkspace: core.confirm }));

import { POST } from "./route";

const waiting = { personId: "p", connectionId: "c", name: "Assistant" };
const before = process.env.ZIFFR_REMOTE_MCP;
beforeAll(() => { process.env.ZIFFR_REMOTE_MCP = "1"; });
afterAll(() => { process.env.ZIFFR_REMOTE_MCP = before; });
beforeEach(() => {
  vi.resetAllMocks();
  core.door.mockResolvedValue(null);
  core.firstDoor.mockResolvedValue(waiting);
});

const post = (body: unknown) => POST(new Request("http://localhost:3000/mcp", {
  method: "POST", body: JSON.stringify(body),
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer zat_token" },
}));
const call = (name: string, args: object, id = 1) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
const answer = async (name: string, args: object) => (await (await post(call(name, args))).json()).result as { isError?: boolean; content: { text: string }[] };

describe("/mcp with no Workspace yet", () => {
  it("prepares and confirms the first Workspace for that connection", async () => {
    core.propose.mockResolvedValue({ id: "proposal", readBack: "Create the Workspace Corner shop.", facts: {}, expiresAt: "2030-01-01T00:00:00Z" });
    core.confirm.mockResolvedValue({ kind: "workspace", state: "done", result: { name: "Corner shop" }, repeated: false });
    const proposed = await answer("propose_workspace", { name: "Corner shop", timeZone: "Europe/Berlin" });
    expect(proposed.isError).toBeFalsy();
    expect(proposed.content[0].text).toContain("Corner shop");
    expect(core.propose).toHaveBeenCalledWith(waiting, expect.objectContaining({ name: "Corner shop" }));
    expect((await answer("confirm_proposal", { id: "proposal" })).isError).toBeFalsy();
    expect(core.confirm).toHaveBeenCalledWith(waiting, "proposal");
  });

  it("lets every other tool do nothing", async () => {
    for (const name of ["list_metrics", "create_metric", "submit_value"]) {
      expect((await answer(name, name === "list_metrics" ? {} : { slug: "x", name: "x", value: 1 })).isError).toBe(true);
    }
    expect(core.propose).not.toHaveBeenCalled();
    expect(core.confirm).not.toHaveBeenCalled();
  });

  it("takes one call a request", async () => {
    const res = await post([call("propose_workspace", { name: "A" }, 1), call("propose_workspace", { name: "B" }, 2)]);
    expect(res.status).toBe(400);
    expect(core.propose).not.toHaveBeenCalled();
  });

  it("answers 401 once the connection may no longer make one", async () => {
    core.firstDoor.mockResolvedValue(null);
    expect((await post(call("propose_workspace", { name: "A" }))).status).toBe(401);
  });
});
