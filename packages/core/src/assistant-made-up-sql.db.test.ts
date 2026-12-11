// The database function behind an assistant connection also refuses a made-up person (GLOSSARY: Showcase Visit),
// called directly with the service role, past the core's own check.
import { randomBytes, randomInt } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { registerClient } from "./assistant-connections";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";

describe("make_assistant_connection and a made-up person", () => {
  it("raises, and stores no key", async () => {
    const w = await workspace("Practice", { practice: true }); cleanups.push(w.cleanup);
    await w.person("owner", { id: w.practiceFor!, email: `a-${randomBytes(4).toString("hex")}@example.test` });
    const ann = await w.madeUp("member");
    const client = await registerClient({ client_name: "Claude", redirect_uris: [REDIRECT] }, `198.51.${randomInt(0, 255)}.${randomInt(1, 254)}`);
    const { error } = await db().rpc("make_assistant_connection", {
      p_workspace: w.id, p_person: ann, p_client: client.id, p_name: "Claude", p_prefix: randomBytes(4).toString("hex"),
      p_secret_hash: randomBytes(16).toString("hex"), p_scopes: ["metrics:read"], p_expires_on: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      p_code_hash: randomBytes(16).toString("hex"), p_redirect_uri: REDIRECT, p_code_challenge: "x".repeat(43), p_resource: "https://example.test/mcp",
    });
    expect(error?.message).toMatch(/made-up/);
    expect((await db().from("access_keys").select("id").eq("created_by", ann)).data).toHaveLength(0);
  });
});
