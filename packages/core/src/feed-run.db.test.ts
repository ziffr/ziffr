// Run now on a Feed (GLOSSARY: Feed, Run now; spec 0149) against the database: who may, the sealed address and secret,
// the rest between two runs, what is announced, and that early values stay Provisional.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { db } from "./db";
import { acceptFeedRunAddress, dismissFeedRunSuggestion, feedAskPath, feedRuns, feedSigningSecret, keepFeedAskAddress, replaceFeedRunSecret, runFeedNow, setFeedRunAddress, suggestFeedRunAddress } from "./feed-run";
import { openFeedRequest } from "./feed-run-request";
import { removeMember } from "./handover";
import { setRole } from "./invitations";
import { createFeed, createFeedKey, revokeFeedKey } from "./feeds";
import { outboundRequest } from "./outbound-request";
import { updateAskAnswered } from "./provisional";
import { openRows } from "./sealed-columns";
import { workspace } from "./test/db-fixtures";
import { createWebhook } from "./webhooks";
import { isSealed } from "./workspace-keys";
import { cancelUpdateRequest, sendUpdateRequest, updateProgress } from "./update-requests";

// No test calls out: what would be sent is read from the mock.
vi.mock("./outbound-request", async (original) => ({ ...(await original<typeof import("./outbound-request")>()), outboundRequest: vi.fn() }));
const sentTo = (url: string) => vi.mocked(outboundRequest).mock.calls.filter(([u]) => u.href === url);

describe("Run now on a Feed", () => {
  let w: Awaited<ReturnType<typeof workspace>>;
  let owner: string, member: string;
  let first: { id: number };
  const admin = () => w.actor(owner, "owner");
  const feedOf = async (name: string, metrics: number[]) => {
    const { id } = await createFeed(admin(), name);
    for (const m of metrics) await w.token(m, id);
    return id;
  };
  const itemsOf = async (metricId: number) => (await db().from("update_request_metrics").select("request_id, period_start").eq("metric_id", metricId)).data ?? [];

  beforeAll(async () => {
    process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 91).toString("base64");
    w = await workspace("Runs");
    owner = await w.person("owner");
    member = await w.person("member");
    first = await w.metric(owner, { name: "First", period: "month" });
    await createWebhook(admin(), { name: "Listener", url: "https://example.com/hook", events: ["value.update_requested"] });
  });
  afterAll(async () => { await w.cleanup(); });

  it("is for Owners and Admins, and refuses an address inside the network", async () => {
    const feed = await feedOf("Roles", [first.id]);
    await expect(runFeedNow(w.actor(member, "member"), feed)).rejects.toThrow();
    await expect(setFeedRunAddress(w.actor(member, "member"), feed, "https://example.com/x")).rejects.toThrow();
    await expect(setFeedRunAddress(admin(), feed, "http://127.0.0.1/x")).rejects.toThrow();
  });

  it("stores the address and the signing secret sealed, and keeps the secret", async () => {
    const feed = await feedOf("Sealed", [first.id]);
    const secret = await feedSigningSecret(admin(), feed);
    await setFeedRunAddress(admin(), feed, "https://example.com/ask");
    expect(await feedSigningSecret(admin(), feed)).toBe(secret);
    const { data } = await db().from("feed_runs").select("feed_id, url, secret").eq("feed_id", feed);
    const [stored] = data as { feed_id: string; url: string; secret: string }[];
    expect(isSealed(stored.url)).toBe(true);
    expect(isSealed(stored.secret)).toBe(true);
    const [open] = await openRows("feed_runs", w.actor(owner, "owner").workspaceId, [stored]);
    expect(open).toMatchObject({ url: "https://example.com/ask", secret });
    expect((await feedRuns(admin(), [feed]))[feed].url).toBe("https://example.com/ask");
  });

  it("announces only the Metrics asked for, covers all the Feed brings, and rests 10 minutes", async () => {
    const a = await w.metric(owner, { name: "Asked", period: "month" });
    const b = await w.metric(owner, { name: "Not asked", period: "month" });
    const feed = await feedOf("Two", [a.id, b.id]);
    await sendUpdateRequest(admin(), { metricId: a.id });
    const { data } = await db().from("webhook_sends").select("id").eq("type", "value.update_requested").eq("workspace_id", admin().workspaceId);
    expect(data?.length).toBe(1);
    const [item] = await itemsOf(b.id);
    expect(await updateAskAnswered(admin().workspaceId, b.id, String(item.period_start), feed, null)).not.toBeNull();
    expect((await updateProgress(admin(), { metricId: a.id }))[0].total).toBe(1);
    await expect(runFeedNow(admin(), feed)).rejects.toThrow("10 minutes");
  });

  it("does not count an ask of a cancelled request", async () => {
    const sara = await w.person("member");
    const m = await w.metric(owner, { name: "Cancelled", period: "month" });
    await w.token(m.id, sara);
    const sent = await sendUpdateRequest(admin(), { metricId: m.id });
    await cancelUpdateRequest(admin(), sent.id);
    const again = await openFeedRequest(admin(), [{ id: m.id, period: "month" }]);
    expect(again).not.toBeNull();
    expect((await itemsOf(m.id))[0].request_id).toBe(again);
  });

  it("keeps a started Feed covered when the request is cancelled, until it expires", async () => {
    const m = await w.metric(owner, { name: "Started", period: "month" });
    const feed = await feedOf("Started feed", [m.id]);
    const sent = await sendUpdateRequest(admin(), { metricId: m.id });
    await cancelUpdateRequest(admin(), sent.id);
    const [item] = await itemsOf(m.id);
    const ask = () => updateAskAnswered(admin().workspaceId, m.id, String(item.period_start), feed, null);
    expect(await ask()).toEqual({ requestId: sent.id });
    await db().from("update_requests").update({ expires_on: "2000-01-01" }).eq("id", sent.id);
    expect(await ask()).toBeNull();
  });

  it("replaces the run secret on request and when a Feed Key is revoked", async () => {
    const m = await w.metric(owner, { name: "Secret", period: "month" });
    const feed = await feedOf("Secret feed", [m.id]);
    const first = await feedSigningSecret(admin(), feed);
    await keepFeedAskAddress(admin(), feed, "ask-1", "");
    await expect(replaceFeedRunSecret(w.actor(member, "member"), feed)).rejects.toThrow("Owners and Admins");
    await replaceFeedRunSecret(admin(), feed);
    expect((await feedRuns(admin(), [feed]))[feed].hasSecret).toBe(false);
    expect(await feedAskPath(admin(), feed)).toBeNull();
    const second = await feedSigningSecret(admin(), feed);
    expect(second).not.toBe(first);
    const { id } = await createFeedKey(admin(), feed, { name: "k", expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    await revokeFeedKey(admin(), id);
    expect((await feedRuns(admin(), [feed]))[feed].hasSecret).toBe(false);
  });

  it("forgets every run secret of the Workspace when an Owner or Admin is demoted or removed", async () => {
    const feed = await feedOf("Role loss", [first.id]);
    const demoted = await w.person("admin");
    const removed = await w.person("admin");
    const plain = await w.person("member");
    const has = async () => (await feedRuns(admin(), [feed]))[feed].hasSecret;
    await feedSigningSecret(admin(), feed);
    await keepFeedAskAddress(admin(), feed, "ask-2", "");
    await setRole(admin(), plain, "guest");
    await removeMember(admin(), plain, owner);
    await setRole(admin(), demoted, "owner");
    await setRole(admin(), demoted, "admin");
    expect(await has()).toBe(true);
    await setRole(admin(), demoted, "member");
    expect(await has()).toBe(false);
    expect(await feedAskPath(admin(), feed)).toBeNull();
    await feedSigningSecret(admin(), feed);
    await removeMember(admin(), removed, owner);
    expect(await has()).toBe(false);
    const { data } = await db().from("audit_events").select("kind").eq("workspace_id", admin().workspaceId).eq("kind", "member.run_secrets_forgotten");
    expect(data?.length).toBe(2);
  });

  const asFeed = (feedId: string) => ({ feedId, workspaceId: admin().workspaceId, feed: true as const, key: { id: "k", scopes: [] } }) as never;

  it("never calls a suggested address until an Owner or Admin accepts it", async () => {
    const feed = await feedOf("Suggested", [first.id]);
    await feedSigningSecret(admin(), feed);
    const url = "https://example.com/suggested";
    await expect(suggestFeedRunAddress(asFeed(feed), "http://127.0.0.1/x")).rejects.toThrow();
    expect(await suggestFeedRunAddress(asFeed(feed), url)).toEqual({ suggested: true });
    expect((await feedRuns(admin(), [feed]))[feed]).toMatchObject({ url: "", suggested: url });
    const { data } = await db().from("feed_runs").select("suggested_url").eq("feed_id", feed);
    expect(isSealed(String((data as { suggested_url: string }[])[0].suggested_url))).toBe(true);
    await runFeedNow(admin(), feed);
    expect(sentTo(url)).toEqual([]);
    await expect(acceptFeedRunAddress(w.actor(member, "member"), feed, url)).rejects.toThrow();
    await expect(acceptFeedRunAddress({ ...admin(), key: { id: "k", scopes: ["metrics:read"] } } as never, feed, url)).rejects.toThrow();
    await expect(acceptFeedRunAddress(admin(), feed, "https://example.com/other")).rejects.toThrow("changed");
    await acceptFeedRunAddress(admin(), feed, url);
    expect((await feedRuns(admin(), [feed]))[feed]).toMatchObject({ url, suggested: "" });
    expect(sentTo(url)).toEqual([]);
  });

  it("keeps the parsed form of an address and refuses characters nobody sees", async () => {
    const feed = await feedOf("Look-alike", [(await w.metric(owner, { name: "Look-alike visits" })).id]);
    for (const hidden of ["\u200b", "\u202e", "\u0007", "\u2066", "\n"]) await expect(suggestFeedRunAddress(asFeed(feed), `https://exam${hidden}ple.com/x`)).rejects.toThrow("cannot be seen");
    // A Cyrillic "a" in the host shows as what it is.
    await suggestFeedRunAddress(asFeed(feed), "https://ex\u0430mple.com:443/a b");
    const { suggested } = (await feedRuns(admin(), [feed]))[feed];
    expect(suggested).toMatch(/^https:\/\/xn--[a-z0-9-]+\.com\/a%20b$/);
    await acceptFeedRunAddress(admin(), feed, suggested);
    await setFeedRunAddress(admin(), feed, "HTTPS://Example.COM");
    expect((await feedRuns(admin(), [feed]))[feed].url).toBe("https://example.com/");
  });

  it("never replaces an accepted address by itself, and drops a dismissed suggestion", async () => {
    const feed = await feedOf("Kept", [first.id]);
    await setFeedRunAddress(admin(), feed, "https://example.com/mine");
    await suggestFeedRunAddress(asFeed(feed), "https://example.com/theirs");
    expect((await feedRuns(admin(), [feed]))[feed]).toMatchObject({ url: "https://example.com/mine", suggested: "https://example.com/theirs" });
    await dismissFeedRunSuggestion(admin(), feed);
    expect((await feedRuns(admin(), [feed]))[feed]).toMatchObject({ url: "https://example.com/mine", suggested: "" });
  });

  it.each([[200, "asked"], [500, "failed"]])("signs the call, and a %i answer leaves the run %s", async (status, state) => {
    const feed = await feedOf(`Called ${status}`, [first.id]);
    const secret = await feedSigningSecret(admin(), feed);
    const url = `https://example.com/ask-${status}`;
    await setFeedRunAddress(admin(), feed, url);
    vi.mocked(outboundRequest).mockResolvedValue({ status } as never);
    await runFeedNow(admin(), feed);
    const [[, sent]] = sentTo(url);
    const headers = sent.headers as Record<string, string>;
    expect(headers["x-ziffr-signature"]).toContain(createHmac("sha256", secret).update(`${headers["x-ziffr-timestamp"]}.${sent.body}`).digest("hex"));
    expect((await feedRuns(admin(), [feed]))[feed].state).toBe(state);
  });
});
