// "To finish, do this" against the real database (spec 0068, amendment 2026-12-09; GLOSSARY: Pack, Feed, Feed Key): the Feed Key is made at the press, once, with the person's normal permission; the key is in the answer and in
// no stored Pack, no audit entry. What the install declares is stood in for by a fake `packAfter`: the install itself is
// tested elsewhere.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { createFeed, listFeeds } from "./feeds";
import { listAccessKeys } from "./access-keys";
import { opened, workspace } from "./test/db-fixtures";

const declared = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("./pack-after", () => ({ packAfter: async () => declared.value }));
import { makePackFeedKey, packNextState } from "./pack-set-up-next";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const SITE = "https://ziffr.example.test";
async function installed(next: { text: string; link?: string; copy?: string }[]) {
  const w = await workspace("Steps"); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const m = await w.metric(owner, { sources: ["web_form", "api"] });
  declared.value = {
    installId: 1, name: "GitHub activity",
    declarations: { setUp: { line: "x", happens: ["y"], next }, metrics: [{ key: "commits", comesFrom: "system", takesValues: true }], feeds: [] },
    metrics: [{ id: m.id, name: "Commits", key: "commits", edits: true }],
  };
  return { w, owner, m };
}
const STEPS = [{ text: "Add the secret in {workspaceName}.", copy: "url: {feedUrl}" }];

describe("the steps of a set-up Pack", () => {
  it("shows the steps filled and makes nothing", async () => {
    const { w, owner } = await installed([{ text: "Open {workspaceName}.", link: "https://example.com/help", copy: "to {feedUrl}" }]);
    const state = await packNextState(w.actor(owner), 1, SITE);
    expect(state?.canKey).toBe(true);
    expect(state?.steps[0].copy).toBe(`to ${SITE}/api/v1/feed/observations`);
    expect(state?.steps[0].text).toMatch(/^Open .+\.$/);
    expect(await listFeeds(w.actor(owner))).toHaveLength(0);
  });

  it("makes the Feed only at the press, adds it as Submitter and shows the key once", async () => {
    const { w, owner, m } = await installed(STEPS);
    await packNextState(w.actor(owner), 1, SITE);
    expect(await listFeeds(w.actor(owner))).toHaveLength(0);
    const { secret: key } = await makePackFeedKey(w.actor(owner), 1);
    expect(key.length).toBeGreaterThan(20);
    const feeds = await listFeeds(w.actor(owner));
    expect(feeds.map((f) => f.name)).toEqual(["GitHub activity (set-up)"]);
    const { data: tokens } = await db().from("tokens").select("submitter_id").eq("metric_id", m.id);
    expect(tokens?.map((t) => t.submitter_id)).toContain(feeds[0].id);
    // The key is nowhere in the audit log or the listing of keys.
    const audit = await opened("audit_events", w.id, (await db().from("audit_events").select("*").eq("workspace_id", w.id)).data);
    expect(JSON.stringify(audit)).not.toContain(key);
    expect(JSON.stringify(await listAccessKeys(w.actor(owner)))).not.toContain(key);
  });

  it("never uses a Feed that only carries the same name", async () => {
    const { w, owner } = await installed(STEPS);
    const foreign = await createFeed(w.actor(owner), "GitHub activity (set-up)");
    await makePackFeedKey(w.actor(owner), 1);
    const feeds = await listFeeds(w.actor(owner));
    expect(feeds).toHaveLength(2);
    const { data: keys } = await db().from("tokens").select("submitter_id").eq("submitter_id", foreign.id);
    expect(keys ?? []).toHaveLength(0);
  });

  it("refuses a person who may not create Feeds, and makes nothing", async () => {
    const { w, owner } = await installed(STEPS);
    const member = await w.person("member");
    await expect(makePackFeedKey(w.actor(member, "member"), 1)).rejects.toBeInstanceOf(Forbidden);
    expect(await listFeeds(w.actor(owner))).toHaveLength(0);
  });

  it("deletes the Feed again when linking it fails, and says the first error", async () => {
    const { w, owner } = await installed(STEPS);
    (declared.value as { metrics: { id: number }[] }).metrics[0].id = 2_000_000_000;
    await expect(makePackFeedKey(w.actor(owner), 1)).rejects.toThrow();
    expect(await listFeeds(w.actor(owner))).toHaveLength(0);
  });

  it("refuses an install that lists no steps", async () => {
    const { w, owner } = await installed(STEPS);
    (declared.value as { declarations: { setUp: object } }).declarations.setUp = { line: "x", happens: ["y"] };
    await expect(makePackFeedKey(w.actor(owner), 1)).rejects.toThrow(/no Feed/);
  });
});
