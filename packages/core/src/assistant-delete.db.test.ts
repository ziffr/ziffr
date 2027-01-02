// Ticket #1497 (GLOSSARY: Metric, Access Key, Prompt): an assistant's sign-in deletes no Metric, whichever way it is
// asked, while a program's key still does; what it reads about a deletion counts and never names; and creating a
// Metric says what happened about each Submitter's first message.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, type Actor, type Scope, type KeyActor } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { ASSISTANT_DELETES_NOTHING, createMetricWithKey, deleteMetricWithKey, previewMetricDeletionWithKey } from "./api-metrics";
import { db } from "./db";
import { createFeed } from "./feeds";
import { deleteMetric, metricEffects, type MetricEffects } from "./metrics";
import { deleteChosenMetrics } from "./metric-delete";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";
import { getMetrics } from "./workspace-data";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
type Ws = Awaited<ReturnType<typeof ws>>;
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function keyFor(w: Ws, person: string, scopes: Scope[] = ["metrics:read", "metrics:write"]) {
  const { secret } = await createAccessKey(w.actor(person, "member"), { name: "Cleanup", scopes, expiresOn: inDays(30) });
  return (await actorForKey(secret)) as KeyActor;
}
/** Turns a key into an assistant's, as an OAuth connection makes it. */
async function connected(key: KeyActor) {
  const client = `zc_${randomUUID().replaceAll("-", "").slice(0, 22)}`;
  await db().from("oauth_clients").insert({ id: client, name: "Assistant", redirect_uris: ["https://assistant.example.test/cb"] });
  cleanups.unshift(async () => { await db().from("access_keys").delete().eq("id", Number(key.key.id)); await db().from("oauth_clients").delete().eq("id", client); });
  const { error } = await db().from("access_keys").update({ kind: "assistant", oauth_client_id: client }).eq("id", Number(key.key.id));
  expect(error).toBeNull();
  return key;
}
const exists = async (w: Ws, id: number) => (await getMetrics(w.id)).some((m) => m.id === id);

describe("deleting a Metric with an assistant's sign-in", () => {
  it("is refused on every path, and a program's key still deletes", async () => {
    const w = await ws(); const ben = await w.person("member");
    const mine = await w.metric(ben, { name: "Old leads" });
    const assistant = await connected(await keyFor(w, ben));
    await expect(deleteMetricWithKey(assistant, mine.slug, "Old leads")).rejects.toThrow(ASSISTANT_DELETES_NOTHING);
    // The core's other ways refuse any key at all, an assistant's with them.
    await expect(deleteMetric(assistant as unknown as Actor, mine.id, "Old leads")).rejects.toBeInstanceOf(Forbidden);
    await expect(deleteChosenMetrics(assistant as unknown as Actor, [mine.id], {}, "Old leads", "x")).rejects.toBeInstanceOf(Forbidden);
    // A key whose kind cannot be read is refused too.
    const unknown: KeyActor = { ...assistant, key: { ...assistant.key, id: "999999999" } };
    await expect(deleteMetricWithKey(unknown, mine.slug, "Old leads")).rejects.toThrow(ASSISTANT_DELETES_NOTHING);
    expect(await exists(w, mine.id)).toBe(true);
    await expect(deleteMetricWithKey(await keyFor(w, ben), mine.slug, "Old leads")).resolves.toEqual({ values: 0 });
    expect(await exists(w, mine.id)).toBe(false);
  });

  it("reads what deleting would do, counted and never named, and only its owner learns it", async () => {
    const w = await ws(); const ben = await w.person("member"); const sara = await w.person("owner");
    const mine = await w.metric(ben, { name: "Leads" });
    await w.value(mine.id, "2026-10-01", 3);
    await share(w.actor(ben, "member"), "metric", mine.id, sara, "viewer");
    await w.metric(sara, { name: "Secret margin", formula: `{${mine.slug}} * 2` });
    const assistant = await connected(await keyFor(w, ben));
    const read = await previewMetricDeletionWithKey(assistant, mine.slug);
    expect(read).toMatchObject({ metric: mine.slug, name: "Leads", url: expect.stringContaining(`/metrics/${mine.slug}`) });
    expect(read.summary).toMatch(/Nothing was deleted.*1 value.*in Ziffr/);
    expect(read.in_the_way.join(" ")).toMatch(/1 other Metric/);
    expect(JSON.stringify(read)).not.toMatch(/Secret|margin/);
    expect(await exists(w, mine.id)).toBe(true);
    // A viewer is told only that it is not theirs to delete; someone who does not see it learns nothing.
    const hers = await previewMetricDeletionWithKey(await connected(await keyFor(w, sara)), mine.slug);
    expect(hers).toMatchObject({ summary: expect.stringMatching(/cannot delete/), in_the_way: ["Only its Metric Owner deletes it."], also_changes: [] });
    const ann = await w.person("member");
    await expect(previewMetricDeletionWithKey(await keyFor(w, ann), mine.slug)).rejects.toBeInstanceOf(Forbidden);
    await expect(previewMetricDeletionWithKey(await keyFor(w, ben, ["metrics:read"]), mine.slug)).rejects.toThrow(/Create metrics/);
  });
});

describe("what creating a Metric says about the first message", () => {
  it("says sent, waiting, not sent, the daily limit, a fed Metric and nobody", async () => {
    const w = await ws(); const ben = await w.person("owner"); const lee = await w.person("member");
    const [sara, ann, kim] = [await w.person("member"), await w.person("member"), await w.person("member")];
    const { id: feed } = await createFeed(w.actor(ben, "owner"), "Sync");
    const { secret } = await createAccessKey(w.actor(ben, "owner"), { name: "Setup", scopes: ["metrics:read", "metrics:write", "metrics:edit"], expiresOn: inDays(30) });
    const key = (await actorForKey(secret)) as KeyActor;
    const outcomes: Record<string, Awaited<ReturnType<MetricEffects["promptSubmitter"]>>> = {
      [lee]: { connector: "email", state: "sent", chosen: false },
      [sara]: { connector: "email", state: "queued", chosen: false },
      [ann]: { connector: "email", state: "outbox", chosen: false, notSent: "Not sent: why." },
      [kim]: { connector: "email", state: "failed", chosen: false, stopped: true },
    };
    const fx: MetricEffects = { ...metricEffects, promptSubmitter: vi.fn(async (_m: number, who: string) => outcomes[who]) };

    const made = await createMetricWithKey(key, { name: "Calls", submit: true, submitters: [lee, sara, ann, kim] }, fx);
    const said = Object.fromEntries((made.first_messages ?? []).map((m) => [m.person_id, [m.state, m.words]]));
    expect(said[lee]).toEqual(["sent", "A first message was sent by email. Whether it arrived is not known."]);
    expect(said[ben]?.[0]).toBe("not_sent");
    expect(said[sara]).toEqual(["waiting", "A first message by email is waiting to be sent: it has not gone out yet."]);
    expect(said[ann]).toEqual(["not_sent", "No message was sent: it waits in Ziffr's Outbox. Not sent: why."]);
    expect(said[kim]).toEqual(["not_sent", "No message was sent: they unsubscribed from requests by email."]);

    // The sixth first message a day to one person is held back, and the answer says so.
    for (let n = 2; n <= 5; n++) await createMetricWithKey(key, { name: `Calls ${n}`, submitters: [lee] }, fx);
    const sixth = await createMetricWithKey(key, { name: "Calls 6", submitters: [lee] }, fx);
    expect(sixth.first_messages).toEqual([{ person_id: lee, state: "limit", words: expect.stringMatching(/^No first message was sent: the limit of 5/) }]);

    // A Feed among the Submitters makes the Metric fed: nobody is asked, and the answer says why.
    const synced = await createMetricWithKey(key, { name: "Synced", submitters: [sara, feed] }, fx);
    const why = Object.fromEntries((synced.first_messages ?? []).map((m) => [m.person_id, [m.state, m.words]]));
    expect(why[sara]).toEqual(["not_sent", "No first message was sent: this Metric takes its values from a spreadsheet or a system."]);
    expect(why[feed]?.[0]).toBe("feed");

    expect((await createMetricWithKey(key, { name: "Nobody" }, fx)).first_messages).toEqual([]);
  });
});
