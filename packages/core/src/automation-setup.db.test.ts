// The automation set-up command against the real database (GLOSSARY: Installation, Feed Key, Webhook).
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { actorForSecret } from "./access-keys";
import { checkFeedKey, setUpAutomation, type AutomationResult, type SendValue } from "./automation-setup";
import { parseArgs, run } from "./automation-setup-cli";
import { db } from "./db";
import { submitFeedObservations } from "./feeds";

const made: string[] = [];
afterEach(async () => {
  for (const id of made.splice(0)) await db().from("workspaces").delete().eq("id", id);
});

const address = () => `auto-${randomUUID().slice(0, 8)}@example.com`;
const send: SendValue = async (secret, item) => {
  const feed = await actorForSecret(secret);
  if (!feed || !("feed" in feed)) return { status: "refused" };
  return (await submitFeedObservations(feed, [item]))[0];
};
async function setUp(args: string[]): Promise<{ code: number; out: AutomationResult }> {
  let out: AutomationResult = {};
  const code = await run(args, (line) => { out = JSON.parse(line); }, send);
  if (out.workspace) made.push(out.workspace.id);
  return { code, out };
}

describe("automation set-up", () => {
  it("makes the Workspace, Feed and key once, and replaces the key only with --rotate", async () => {
    const admin = address();
    const first = await setUp(["--admin", admin]);
    expect(first.out.workspace?.created).toBe(true);
    expect(first.out.feedKey).toMatch(/^zk_/);

    const again = await setUp(["--admin", admin]);
    expect(again.out).toMatchObject({ workspace: { id: first.out.workspace!.id, created: false }, feed: { id: first.out.feed!.id, created: false }, feedKeyExists: true });
    expect(again.out.feedKey).toBeUndefined();

    const rotated = await setUp(["--admin", admin, "--rotate"]);
    expect(rotated.out.feedKey).toMatch(/^zk_/);
    expect(await actorForSecret(first.out.feedKey!)).toBeNull();
    expect(await actorForSecret(rotated.out.feedKey!)).not.toBeNull();
    const { data: log } = await db().from("audit_events").select("kind").eq("workspace_id", first.out.workspace!.id);
    expect(log!.map((l) => l.kind)).toEqual(expect.arrayContaining(["feed.created", "feed.key_created"]));
  });

  it("checks that a value arrives and leaves no Metric behind", async () => {
    const { code, out } = await setUp(["--admin", address(), "--check"]);
    expect(out.check).toEqual({ ok: true });
    expect(code).toBe(0);
    const { data } = await db().from("metrics").select("id").eq("workspace_id", out.workspace!.id);
    expect(data).toEqual([]);
  });

  it("removes the test Metric when sending fails, and refuses another Feed's key", async () => {
    const admin = address();
    const out: AutomationResult = {};
    const actor = await setUpAutomation({ admin, name: "n8n" }, out);
    made.push(actor.workspaceId);
    const failed = await checkFeedKey(actor, out.feed!.id, out.feedKey!, async () => { throw new Error("no app"); });
    expect(failed.ok).toBe(false);
    expect((await db().from("metrics").select("id").eq("workspace_id", actor.workspaceId)).data).toEqual([]);
    const other: AutomationResult = {};
    await setUpAutomation({ admin, name: "other" }, other);
    expect((await checkFeedKey(actor, out.feed!.id, other.feedKey!, send)).ok).toBe(false);
  });

  it("makes a Webhook once and gives a new secret only with --rotate", async () => {
    const args = ["--admin", address(), "--webhook-url", "https://example.com/hook"];
    const first = await setUp(args);
    expect(first.out.webhook?.secret).toMatch(/^whsec_/);
    expect((await setUp(args)).out.webhook).toEqual({ id: first.out.webhook!.id, exists: true });
    const rotated = await setUp([...args, "--rotate"]);
    expect(rotated.out.webhook?.secret).toMatch(/^whsec_/);
    expect(rotated.out.webhook?.secret).not.toBe(first.out.webhook?.secret);
  });

  it("finds the Feed again under a name with odd spaces, and --rotate never makes one", async () => {
    const admin = address();
    const first = await setUp(["--admin", admin, "--name", "  my   n8n "]);
    const rotated = await setUp(["--admin", admin, "--name", "my n8n", "--rotate"]);
    expect(rotated.out.feed).toMatchObject({ id: first.out.feed!.id, created: false });
    expect(await actorForSecret(first.out.feedKey!)).toBeNull();
    await expect(setUp(["--admin", admin, "--name", "typo", "--rotate"])).rejects.toThrow("to rotate");
    await expect(setUp(["--admin", address(), "--rotate"])).rejects.toThrow();
    const { data } = await db().from("feeds").select("person_id").eq("workspace_id", first.out.workspace!.id);
    expect(data).toHaveLength(1);
  });

  it("refuses another Webhook address and keeps chosen events", async () => {
    const admin = address();
    const first = await setUp(["--admin", admin, "--webhook-url", "https://example.com/hook", "--events", "alert.fired"]);
    await expect(setUp(["--admin", admin, "--webhook-url", "https://example.com/other", "--rotate"])).rejects.toThrow("another address");
    expect(await actorForSecret(first.out.feedKey!)).not.toBeNull();
    await setUp(["--admin", admin, "--webhook-url", "https://example.com/hook"]);
    const { data } = await db().from("webhooks").select("events").eq("workspace_id", first.out.workspace!.id);
    expect(data).toEqual([{ events: ["alert.fired"] }]);
  });

  it("refuses wrong arguments and a plain-http Webhook address before making anything", async () => {
    expect(() => parseArgs([])).toThrow();
    expect(() => parseArgs(["--admin", "a@b.de", "--events", "nope"])).toThrow();
    const out: AutomationResult = {};
    await expect(setUpAutomation({ admin: address(), name: "n8n", webhookUrl: "http://n8n:5678/x" }, out)).rejects.toThrow("https");
    expect(out).toEqual({});
  });
});
