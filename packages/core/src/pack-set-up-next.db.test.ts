// "To finish, do this" against the real database (spec 0068, amendment 2026-12-09; GLOSSARY: Pack, Feed, Feed Key): a step that
// uses {feedKey} makes the Feed Key at the press, once, with the person's normal permission; the key is in the answer and in
// no stored Pack, no audit entry. What the install declares is stood in for by a fake `packAfter`: the install itself is
// tested elsewhere.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { listFeeds } from "./feeds";
import { listAccessKeys } from "./access-keys";
import { opened, workspace } from "./test/db-fixtures";

const declared = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("./pack-after", () => ({ packAfter: async () => declared.value }));
import { finishPackSteps, packNextState } from "./pack-set-up-next";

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
const KEYED = [{ text: "Add the secret in {workspaceName}.", copy: "key: {feedKey}\nurl: {feedUrl}" }];

describe("the steps of a set-up Pack", () => {
  it("shows steps without a key at once, filled, and makes nothing", async () => {
    const { w, owner } = await installed([{ text: "Open {workspaceName}.", link: "https://example.com/help", copy: "to {feedUrl}" }]);
    const state = await packNextState(w.actor(owner), 1, SITE);
    expect(state?.needsKey).toBe(false);
    expect(state?.steps?.[0].copy).toBe(`to ${SITE}/api/v1/feed/observations`);
    expect(state?.steps?.[0].text).toMatch(/^Open .+\.$/);
    expect(await listFeeds(w.actor(owner))).toHaveLength(0);
  });

  it("holds steps that need a key back, and makes no key until pressed", async () => {
    const { w, owner } = await installed(KEYED);
    const state = await packNextState(w.actor(owner), 1, SITE);
    expect(state).toMatchObject({ count: 1, needsKey: true, steps: null });
    expect(await listFeeds(w.actor(owner))).toHaveLength(0);
  });

  it("makes the Feed, adds it as Submitter and shows the key once", async () => {
    const { w, owner, m } = await installed(KEYED);
    const steps = await finishPackSteps(w.actor(owner), 1, SITE);
    const key = /key: (\S+)\n/.exec(steps[0].copy ?? "")?.[1] ?? "";
    expect(key.length).toBeGreaterThan(20);
    expect(steps[0].copy).toContain(`url: ${SITE}/api/v1/feed/observations`);
    const feeds = await listFeeds(w.actor(owner));
    expect(feeds.map((f) => f.name)).toEqual(["GitHub activity"]);
    const { data: tokens } = await db().from("tokens").select("submitter_id").eq("metric_id", m.id);
    expect(tokens?.map((t) => t.submitter_id)).toContain(feeds[0].id);
    // The key is nowhere in the audit log or the listing of keys.
    const audit = await opened("audit_events", w.id, (await db().from("audit_events").select("*").eq("workspace_id", w.id)).data);
    expect(JSON.stringify(audit)).not.toContain(key);
    expect(JSON.stringify(await listAccessKeys(w.actor(owner)))).not.toContain(key);
  });

  it("reuses the Feed of the same name and makes one more key", async () => {
    const { w, owner } = await installed(KEYED);
    await finishPackSteps(w.actor(owner), 1, SITE);
    await finishPackSteps(w.actor(owner), 1, SITE);
    expect(await listFeeds(w.actor(owner))).toHaveLength(1);
  });

  it("refuses a person who may not create Feeds, and makes nothing", async () => {
    const { w, owner } = await installed(KEYED);
    const member = await w.person("member");
    await expect(finishPackSteps(w.actor(member, "member"), 1, SITE)).rejects.toBeInstanceOf(Forbidden);
    expect(await listFeeds(w.actor(owner))).toHaveLength(0);
  });

  it("refuses an install that lists no steps", async () => {
    const { w, owner } = await installed(KEYED);
    (declared.value as { declarations: { setUp: object } }).declarations.setUp = { line: "x", happens: ["y"] };
    await expect(finishPackSteps(w.actor(owner), 1, SITE)).rejects.toThrow(/no steps/);
  });
});
