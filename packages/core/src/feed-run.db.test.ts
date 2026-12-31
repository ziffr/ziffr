// Run now on a Feed (GLOSSARY: Feed, Run now; spec 0149) against the database: who may, the sealed address and secret,
// the rest between two runs, what is announced, and that early values stay Provisional.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { feedRuns, feedSigningSecret, runFeedNow, setFeedRunAddress } from "./feed-run";
import { openFeedRequest } from "./feed-run-request";
import { createFeed } from "./feeds";
import { updateAskAnswered } from "./provisional";
import { openRows } from "./sealed-columns";
import { workspace } from "./test/db-fixtures";
import { createWebhook } from "./webhooks";
import { isSealed } from "./workspace-keys";
import { cancelUpdateRequest, sendUpdateRequest, updateProgress } from "./update-requests";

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
});
