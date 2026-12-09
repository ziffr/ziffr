// Asking what an Idempotency-Key recorded (ticket #2370; GLOSSARY: Access Key, Feed): running and done, the progress and
// the stored answer, and that a key only ever finds its own rows: another key's, an unknown and an expired key all answer
// null alike.
import { afterEach, describe, expect, it } from "vitest";
import type { KeyActor } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { idempotencyStatus, once } from "./api-submissions";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ben = await w.person("member");
  const keyOf = async (name: string) => (await actorForKey((await createAccessKey(w.actor(ben), { name, scopes: ["values:submit"], expiresOn: inDays(30) })).secret)) as KeyActor;
  return { first: await keyOf("First"), second: await keyOf("Second") };
}

describe("idempotencyStatus", () => {
  it("says running with the items taken so far, then done with the stored answer", async () => {
    const { first } = await setup();
    let seen: Awaited<ReturnType<typeof idempotencyStatus>> = null;
    const answer = async (run: { record: (r: unknown) => Promise<void> }) => {
      await run.record({ metric: "a", status: "recorded" });
      seen = await idempotencyStatus(first, "run-1");
      return { status: 200, body: { results: [{ metric: "a", status: "recorded" }, { metric: "b", status: "recorded" }] } };
    };
    await once(first, "run-1", { n: 2 }, answer, { resumable: true, items: 2 });
    expect(seen).toMatchObject({ state: "running", items_total: 2, items_done: 1, results: [{ metric: "a", status: "recorded" }] });
    expect(await idempotencyStatus(first, "run-1")).toMatchObject({ state: "done", items_total: 2, items_done: 2 });
  });

  it("gives a single value's answer as its one item", async () => {
    const { first } = await setup();
    await once(first, "one", { n: 1 }, async () => ({ status: 201, body: { status: "recorded", value: 5 } }), { items: 1 });
    expect(await idempotencyStatus(first, "one")).toMatchObject({ state: "done", items_total: 1, items_done: 1, results: [{ status: "recorded", value: 5 }] });
  });

  it("answers null for an unknown key, another key's key and an expired one", async () => {
    const { first, second } = await setup();
    await once(first, "mine", { n: 1 }, async () => ({ status: 200, body: { results: [] } }));
    expect(await idempotencyStatus(first, "nothing")).toBeNull();
    expect(await idempotencyStatus(second, "mine")).toBeNull();
    await db().from("api_idempotency").update({ created_at: new Date(Date.now() - 25 * 3_600_000).toISOString() }).eq("key_id", Number(first.key.id)).eq("idempotency_key", "mine");
    expect(await idempotencyStatus(first, "mine")).toBeNull();
  });
});
