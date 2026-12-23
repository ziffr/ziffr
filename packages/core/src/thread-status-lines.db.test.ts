// The status lines of a Thread (GLOSSARY: Thread, Action): one line for each change of state a person makes, whichever
// way in, saying who and with what note; it is not a reply, so it tells and sends nothing more.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { closeActions } from "./action-state";
import { REPLIES_PER_KEY_CREATOR_PER_DAY } from "./ask-limits";
import { actionThreadLines } from "./page-data";
import { markTaskDone, reply, setActionStatus } from "./questions";
import { openRows } from "./sealed-columns";
import { workspace } from "./test/db-fixtures";
import { finishTask } from "./threads";
import { FROM_APP } from "./webhook-events";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); }, 120_000);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member"); const dan = await w.person("member");
  const m = await w.metric(sara);
  const make = (kind: "task" | "question" = "task") => w.action({ metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: ben, kind });
  const lines = async (id: number) => (await openRows("thread_messages", w.id, (await db().from("thread_messages").select("*").eq("action_id", id).order("id")).data as Record<string, unknown>[]))
    .map((r) => ({ by: r.author_id, body: r.body, line: r.status_line, via: r.via }));
  const told = async (id: number) => ((await db().from("deliveries").select("kind").eq("action_id", id).order("created_at")).data ?? []).map((d) => d.kind);
  return { w, sara, ben, dan, make, lines, told };
}

describe("the line a change of state leaves in the Thread", () => {
  it("says who marked done, reopened and closed, once each, and is not a reply", async () => {
    const t = await setup();
    const id = await t.make();
    await markTaskDone(t.w.actor(t.ben, "member"), id);
    await setActionStatus(t.w.actor(t.sara), id, "open");
    await setActionStatus(t.w.actor(t.sara), id, "closed");
    await setActionStatus(t.w.actor(t.sara), id, "closed");
    expect(await t.lines(id)).toEqual([
      { by: t.ben, body: "Marked done.", line: true, via: null },
      { by: t.sara, body: "Reopened.", line: true, via: null },
      { by: t.sara, body: "Closed.", line: true, via: null },
    ]);
    // Only the messages there were before: "done" to the asker and "closed" to the assignee.
    expect(await t.told(id)).toEqual(["done", "closed"]);
    expect((await actionThreadLines(t.w.actor(t.sara), id))?.messages.length).toBe(3);
    expect(await actionThreadLines(t.w.actor(t.dan, "member"), id)).toBeNull();
  });

  it("carries the note on one line, telling the asker once", async () => {
    const t = await setup();
    const id = await t.make();
    await markTaskDone(t.w.actor(t.ben, "member"), id, FROM_APP, "Sent to the bank.");
    expect(await t.lines(id)).toEqual([{ by: t.ben, body: "Marked done: Sent to the bank.", line: false, via: null }]);
    expect(await t.told(id)).toEqual(["reply"]);
  });

  it("says the key it came through and does not count against the day's replies", async () => {
    const t = await setup();
    const id = await t.make("question");
    await reply(t.w.actor(t.ben, "member"), id, "42", null);
    const viaKey = { ...t.w.actor(t.sara), viaKey: true, viaLabel: "Claude" } as never;
    await setActionStatus(viaKey, id, "closed");
    expect((await t.lines(id)).at(-1)).toEqual({ by: t.sara, body: "Closed.", line: true, via: "Claude" });
  });

  it("stops writing lines through a key above the day's limit, while the change still happens", async () => {
    const t = await setup();
    const id = await t.make("question");
    const viaKey = { ...t.w.actor(t.sara), viaKey: true, viaLabel: "Claude" } as never;
    await setActionStatus(viaKey, id, "closed");
    for (let i = 1; i < REPLIES_PER_KEY_CREATOR_PER_DAY; i++) await setActionStatus(viaKey, id, i % 2 ? "open" : "closed");
    expect(await t.lines(id)).toHaveLength(REPLIES_PER_KEY_CREATOR_PER_DAY);
    await setActionStatus(viaKey, id, "closed");
    await setActionStatus(viaKey, id, "open");
    expect(await t.lines(id)).toHaveLength(REPLIES_PER_KEY_CREATOR_PER_DAY);
    expect((await db().from("actions").select("status").eq("id", id).single()).data?.status).toBe("open");
    // By hand in the app there is no limit.
    await setActionStatus(t.w.actor(t.sara), id, "closed");
    expect(await t.lines(id)).toHaveLength(REPLIES_PER_KEY_CREATOR_PER_DAY + 1);
  });

  it("is one line for a Webhook, and none for a close nobody made", async () => {
    const t = await setup();
    const done = await t.make();
    await finishTask(t.w.id, done, t.ben, { type: "ticket_system" }, undefined, { via: "To Do", text: "Marked done in To Do" });
    expect(await t.lines(done)).toEqual([{ by: t.ben, body: "Marked done in To Do", line: true, via: "To Do" }]);
    const open = await t.make();
    await closeActions(t.w.id, { ids: [open] }, { type: "system" } as never, "closed");
    expect(await t.lines(open)).toEqual([]);
  });
});
