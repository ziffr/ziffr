// The drive by voice, start to end through /mcp (spec 0134 "The whole drive"; GLOSSARY: Assistant Connection, Assistant
// Proposal): a Workspace, a Metric with its first value, a second person invited with a Task, who joins and does it.
// Acting after a yes is switched off in the product, so the test switches it on.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

vi.mock("@ziffr/core/after-a-yes-switch", () => ({ AFTER_A_YES_OFFERED: true }));
const mails = vi.hoisted(() => [] as { to: string; text: string }[]);
vi.mock("@ziffr/core/mail", async (original) => ({
  ...(await original<typeof import("@ziffr/core/mail")>()),
  mailOn: async () => true,
  sendMail: vi.fn(async (m: { to: string; text?: string }) => { mails.push({ to: m.to, text: String(m.text ?? "") }); }),
}));

import type { Scope } from "@ziffr/core/actor";
import { approveConnection, mcpResource, registerClient, tokenRequest } from "@ziffr/core/assistant-connections";
import { ASSISTANT_PROPOSAL_HANDLERS } from "@ziffr/core/assistant-handlers";
import { releaseHeldProposals } from "@ziffr/core/assistant-held";
import { db } from "@ziffr/core/db";
import { acceptInvitation } from "@ziffr/core/invitations";
import { markTaskDone } from "@ziffr/core/questions";
import { changeRows, workspace } from "@ziffr/core/test/db-fixtures";
import { POST } from "./route";

const MCP = "http://localhost:3000/mcp";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
const before = process.env.ZIFFR_REMOTE_MCP;
beforeAll(() => { process.env.ZIFFR_REMOTE_MCP = "1"; });
afterAll(() => { process.env.ZIFFR_REMOTE_MCP = before; });

const SCOPES: Scope[] = ["metrics:read", "values:submit", "metrics:write", "actions:read", "actions:ask", "workspaces:create", "people:invite", "shares:confirm", "figures:send"];

/** An owner with one Workspace, and an assistant connected with everything the drive needs ticked, also for new Workspaces. */
async function connected() {
  const w = await workspace("Drive"); cleanups.push(w.cleanup);
  const me = await w.person("owner");
  await changeRows("profiles", { id: me }, { email: `owner-${me}@example.test` });
  await changeRows("workspaces", { id: w.id }, { assistants_act_after_yes: true });
  const client = await registerClient({ client_name: "Claude", redirect_uris: [REDIRECT] }, `198.51.${randomInt(0, 255)}.${randomInt(1, 254)}`);
  const verifier = randomBytes(48).toString("base64url");
  const params = { response_type: "code", client_id: client.id, redirect_uri: REDIRECT, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", state: "s", scope: "metrics:read values:submit offline_access", resource: mcpResource() };
  const made = await approveConnection(w.actor(me, "owner"), params, { workspaces: [{ id: w.id, scopes: SCOPES }], defaultId: w.id, endsOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10), newWorkspaceScopes: SCOPES });
  const token = await tokenRequest({ grant_type: "authorization_code", code: new URL(made.redirect).searchParams.get("code")!, code_verifier: verifier, client_id: client.id, redirect_uri: REDIRECT, resource: mcpResource() });
  const transport = new StreamableHTTPClientTransport(new URL(MCP), { fetch: (url, init) => POST(new Request(url, init)), requestInit: { headers: { authorization: `Bearer ${token.access_token}` } } });
  const mcp = new Client({ name: "test", version: "1" });
  await mcp.connect(transport);
  cleanups.push(() => mcp.close());
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await mcp.callTool({ name, arguments: args });
    const text = (r.content as { text: string }[])[0].text;
    expect(r.isError, `${name}: ${text}`).not.toBe(true);
    return JSON.parse(text);
  };
  return { w, me, call };
}

/** The rows of one table that carry these values. */
async function rows(table: string, match: Record<string, unknown>) {
  const { data, error } = await db().from(table as "actions").select("*").match(match);
  if (error) throw new Error(error.message);
  return data as unknown as Record<string, unknown>[];
}

/** As if the person had had time to hear it and say yes. */
async function heard(person: string) {
  for (const r of await rows("assistant_proposals", { person_id: person, state: "open" })) {
    const back = (t: unknown) => new Date(Date.parse(String(t)) - 6000).toISOString();
    await changeRows("assistant_proposals", { id: r.id }, { created_at: back(r.created_at), expires_at: back(r.expires_at) });
  }
}

describe("the drive by voice through /mcp", () => {
  it("makes a Workspace and a Metric, invites a second person with a Task, and sees it done", { timeout: 60_000 }, async () => {
    const { w, me, call } = await connected();

    // "Make me a new one for the bakery."
    const proposed = await call("propose_workspace", { workspace: w.id, name: "Bakery", timeZone: "Europe/Berlin" });
    expect(proposed.readBack).toContain("Bakery");
    expect(await rows("assistant_workspace_creations", { person_id: me })).toEqual([]);
    await heard(me);
    const created = await call("confirm_proposal", { workspace: w.id, id: proposed.id });
    const bakery = String(created.result.workspaceId);
    cleanups.push(async () => { await changeRows("workspaces", { id: bakery }, { assistants_act_after_yes: false }); });
    // The launch migration turns this on for new Workspaces (spec 0134, decision 2); until then an Owner does.
    await changeRows("workspaces", { id: bakery }, { assistants_act_after_yes: true });

    // "I want to track what we sell every day. Yesterday was eight hundred."
    const tracked = await call("create_metric", { workspace: bakery, name: "Daily sales", period: "day", first_value: { value: 800, period: "yesterday" } });
    const [metric] = await rows("metrics", { workspace_id: bakery });
    expect(tracked.first_value, JSON.stringify(tracked)).toMatchObject({ recorded: true, value: 800 });

    // "Bring in Maria ... Yes, do it."
    const address = `maria-${randomUUID()}@example.test`;
    const invite = await call("propose_invitation", { workspace: bakery, email: address, shares: [{ type: "metric", id: metric.id }], figures: true, task: { metric: metric.id, text: "Check last week" } });
    expect(invite.readBack).toContain(address);
    expect(invite.readBack).toContain("Check last week");
    expect(mails.filter((m) => m.to === address)).toEqual([]);
    await heard(me);
    expect((await call("confirm_proposal", { workspace: bakery, id: invite.id })).state).toBe("held");
    await changeRows("assistant_proposals", { person_id: me, state: "held" }, { hold_until: new Date(Date.now() - 1000).toISOString() });
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);

    // Maria joins with the address the invitation went to.
    const secret = mails.filter((m) => m.to === address).map((m) => /\/invite\/([A-Za-z0-9_-]+)/.exec(m.text)?.[1]).find(Boolean)!;
    const maria = await w.person("member");
    await acceptInvitation({ personId: maria, verifiedEmail: address }, secret);
    const [task] = await rows("actions", { workspace_id: bakery });
    expect(task).toBeDefined();
    await markTaskDone({ ...w.actor(maria, "guest"), workspaceId: bakery }, Number(task.id));

    // "Did Maria do it?"
    const invitations = await call("list_invitations", { workspace: bakery });
    expect(JSON.stringify(invitations)).toMatch(/"state":"(accepted|joined)"/);
    const actions = await call("list_actions", { workspace: bakery, role: "asker" });
    expect(actions.actions).toMatchObject([{ status: "answered" }]);
  });
});
