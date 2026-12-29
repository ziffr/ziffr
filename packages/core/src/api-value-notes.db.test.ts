// Value Notes for programs (spec 0064), against the real database: who reads them, who adds one, and when an assistant
// is told to ask for one.
import { afterEach, describe, expect, it, vi } from "vitest";
import { type KeyActor } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { listObservations } from "./api";
import { submitObservation } from "./api-submissions";
import { addValueNoteByKey } from "./api-value-notes";
import type { SubmissionEffects } from "./submissions";
import { rowsOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const ben = await w.person("member");
  const m = await w.metric(ben, { submission_rule: "overwrite" });
  await w.token(m.id, ben);
  const key = async (person: string, scopes: ("metrics:read" | "values:submit")[]) => (await actorForKey((await createAccessKey(w.actor(person, "member"), { name: "Assistant", scopes, expiresOn: inDays(30) })).secret)) as KeyActor;
  return { w, ben, m, key };
}

describe("Value Notes for programs", () => {
  it("adds a note to a value already there, once, and lists it with the value for a key that reads", async () => {
    const s = await setup();
    const reader = await s.key(s.ben, ["metrics:read", "values:submit"]);
    await submitObservation(reader, s.m.slug, { value: 4 }, quiet());
    const first = await addValueNoteByKey(reader, s.m.slug, { note: "Trade fair" });
    expect(await addValueNoteByKey(reader, s.m.slug, { note: "Trade fair" })).toEqual(first);
    expect(await rowsOf("value_notes", { metric_id: s.m.id })).toHaveLength(1);
    const page = await listObservations(reader, s.m.slug, { limit: 10 });
    expect(page.items[0]!.value_notes).toMatchObject([{ note: "Trade fair", added_later: expect.any(Boolean), author: expect.any(String) }]);
  });

  it("tells a key that may not read nothing about a period, and another person writes nowhere", async () => {
    const s = await setup();
    const blind = await s.key(s.ben, ["values:submit"]);
    const nothing = "There is no value here that you can write a note on.";
    await expect(addValueNoteByKey(blind, s.m.slug, { note: "Early" })).rejects.toThrow(nothing);
    await submitObservation(blind, s.m.slug, { value: 4 }, quiet());
    await expect(addValueNoteByKey(blind, s.m.slug, { note: "Mine" })).resolves.toMatchObject({ metric: s.m.slug });
    const other = await s.w.person("member");
    await expect(addValueNoteByKey(await s.key(other, ["values:submit"]), s.m.slug, { note: "Theirs" })).rejects.toThrow();
    await expect(listObservations(blind, s.m.slug, { limit: 10 })).rejects.toThrow();
  });

  it("answers a submit-only key without a Token as for a Metric that does not exist, before the period is looked at", async () => {
    const s = await setup();
    const untokened = await s.w.metric(s.ben, { submission_rule: "overwrite" });
    const blind = await s.key(s.ben, ["values:submit"]);
    const answer = (slug: string, period?: string) => addValueNoteByKey(blind, slug, { period, note: "Guess" }).then(() => null, (e: Error) => [e.name, e.message]);
    const unknown = await answer("no-such-metric");
    expect(unknown?.[0]).toBe("Forbidden");
    for (const period of [undefined, "today", "yesterday", "last_week", "last_month", "last_quarter", "last_year"]) expect(await answer(untokened.slug, period)).toEqual(unknown);
  });

  it("asks an assistant for a note only as the setting says, and never a program", async () => {
    const s = await setup();
    const reader = await s.key(s.ben, ["metrics:read", "values:submit"]);
    const program = await submitObservation(reader, s.m.slug, { value: 4 }, quiet());
    expect(program).not.toHaveProperty("value_note_wanted");
    expect(await submitObservation(reader, s.m.slug, { value: 5, ask_which_period: true }, quiet())).toMatchObject({ value_note_wanted: true });
    expect(await submitObservation(reader, s.m.slug, { value: 6, ask_which_period: true, note: "Sale" }, quiet())).not.toHaveProperty("value_note_wanted");
  });
});
