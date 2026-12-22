// What a list of Questions and tasks is given when a row is opened (GLOSSARY: Action, Thread): the same readers as the
// Action's page, and nothing of the Thread for anyone else.
import { afterEach, describe, expect, it } from "vitest";
import { actionThreadLines } from "./page-data";
import { insertSealed } from "./sealed-columns";
import { share } from "./sharing";
import { createGroup, setGroupMember } from "./team";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); }, 120_000);

describe("a Thread opened in a list", () => {
  it("gives its readers the messages, and others nothing", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const ben = await w.person("member"); const cora = await w.person("member"); const dan = await w.person("member");
    const m = await w.metric(sara);
    await share(w.actor(sara), "metric", m.id, ben, "viewer");
    await share(w.actor(sara), "metric", m.id, cora, "viewer");
    const group = await createGroup(w.actor(sara), "Board");
    await setGroupMember(w.actor(sara), group, ben, true);
    const a = await w.action({ metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: sara, read_group_id: group });
    await insertSealed("thread_messages", w.id, [{ action_id: a, author_id: sara, body: "Freight went up.", via: "To Do" }]);

    const mine = await actionThreadLines(w.actor(sara), a);
    expect(mine).toMatchObject({ mayReply: true, messages: [{ authorId: sara, body: "Freight went up.", via: "To Do", correction: null }] });
    // In the Group: reads, but is not on the Action.
    expect(await actionThreadLines(w.actor(ben, "member"), a)).toMatchObject({ mayReply: false });
    // Sees the Metric, but the Thread is limited to a Group she is not in; and someone who sees nothing.
    expect(await actionThreadLines(w.actor(cora, "member"), a)).toBeNull();
    expect(await actionThreadLines(w.actor(dan, "member"), a)).toBeNull();
    expect(await actionThreadLines(w.actor(sara), -1)).toBeNull();
  });
});
