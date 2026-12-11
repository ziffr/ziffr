// A made-up person (Practice or Showcase, GLOSSARY: Showcase Visit) connects no assistant: a connection is an Access
// Key, and a key outlives the visit, so it would be a way out of the made-up Workspace. The core refuses first;
// the core checks it before the database function runs, which only the core calls (service role).
import { createHash, randomBytes, randomInt } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { approveConnection, mcpResource, registerClient } from "./assistant-connections";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";

describe("a made-up person and an assistant connection", () => {
  it("cannot approve one, and no key is stored for them", async () => {
    const w = await workspace("Practice", { practice: true }); cleanups.push(w.cleanup);
    await w.person("owner", { id: w.practiceFor!, email: `a-${randomBytes(4).toString("hex")}@example.test` });
    const ann = await w.madeUp("member");
    const client = await registerClient({ client_name: "Claude", redirect_uris: [REDIRECT] }, `198.51.${randomInt(0, 255)}.${randomInt(1, 254)}`);
    const challenge = createHash("sha256").update(randomBytes(48).toString("base64url")).digest("base64url");
    const params = { response_type: "code", client_id: client.id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256", scope: "metrics:read", resource: mcpResource() };
    const ends = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    await expect(approveConnection(w.actor(ann, "member"), params, { scopes: ["metrics:read"], endsOn: ends })).rejects.toThrow(/made-up/);
    expect((await db().from("access_keys").select("id").eq("created_by", ann)).data).toHaveLength(0);
  });
});
