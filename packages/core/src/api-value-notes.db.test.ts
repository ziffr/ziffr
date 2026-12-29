// Value Notes for programs (spec 0064), against the real database: who reads them, who adds one, and when an assistant
// is told to ask for one.
import { afterEach, describe, expect, it, vi } from "vitest";
import { type KeyActor } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { listObservations } from "./api";
import { submitObservation } from "./api-submissions";
import { addValueNoteByKey } from "./api-value-notes";
import { db } from "./db";
import type { SubmissionEffects } from "./submissions";
import { rowsOf, workspace } from "./test/db-fixtures";
import { deleteValueNoteForGood, removeValueNote } from "./value-notes";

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

  it("writes nowhere on another person's value with the Owner's or an Editor's submit-only key", async () => {
    const s = await setup();
    const [other, editor] = [await s.w.person("member"), await s.w.person("member")];
    await s.w.token(s.m.id, other);
    await s.w.token(s.m.id, editor);
    expect((await db().from("shares").insert({ workspace_id: s.w.id, object_type: "metric", object_id: s.m.id, user_id: editor, role: "editor" })).error).toBeNull();
    await submitObservation(await s.key(other, ["values:submit"]), s.m.slug, { value: 4 }, quiet());
    for (const person of [s.ben, editor]) await expect(addValueNoteByKey(await s.key(person, ["values:submit"]), s.m.slug, { note: "Not mine" })).rejects.toThrow("There is no value here");
    expect(await rowsOf("value_notes", { metric_id: s.m.id })).toHaveLength(0);
  });

  it("does not answer a submit-only key with another author's note of the same words", async () => {
    const s = await setup();
    const other = await s.w.person("member");
    await s.w.token(s.m.id, other);
    const blind = await s.key(other, ["values:submit"]);
    await submitObservation(blind, s.m.slug, { value: 4 }, quiet());
    const owners = await addValueNoteByKey(await s.key(s.ben, ["metrics:read", "values:submit"]), s.m.slug, { note: "Trade fair" });
    const own = await addValueNoteByKey(blind, s.m.slug, { note: "Trade fair" });
    expect(own.note_id).not.toBe(owners.note_id);
    expect(await addValueNoteByKey(blind, s.m.slug, { note: "Trade fair" })).toEqual(own);
  });

  it("lists no removed note and no note deleted for good", async () => {
    const s = await setup();
    const reader = await s.key(s.ben, ["metrics:read", "values:submit"]);
    await submitObservation(reader, s.m.slug, { value: 4 }, quiet());
    const first = await addValueNoteByKey(reader, s.m.slug, { note: "Removed words" });
    const second = await addValueNoteByKey(reader, s.m.slug, { note: "Deleted words" });
    await removeValueNote(s.w.actor(s.ben, "member"), first.note_id);
    await deleteValueNoteForGood(s.w.actor(s.ben, "member"), second.note_id);
    const page = await listObservations(reader, s.m.slug, { limit: 10 });
    expect(page.items[0]).not.toHaveProperty("value_notes");
  });

  it("gives a Guest no key that could read a held value or an author's name: one made before does nothing", async () => {
    const s = await setup();
    const reader = await s.key(s.ben, ["metrics:read", "values:submit"]);
    await submitObservation(reader, s.m.slug, { value: 4 }, quiet());
    await addValueNoteByKey(reader, s.m.slug, { note: "Trade fair" });
    const person = await s.w.person("member");
    await s.w.share(s.m.id, person);
    const { secret } = await createAccessKey(s.w.actor(person, "member"), { name: "Assistant", scopes: ["metrics:read"], expiresOn: inDays(30) });
    expect(await actorForKey(secret)).not.toBeNull();
    await s.w.setRole(person, "guest");
    expect(await actorForKey(secret)).toBeNull();
    await expect(createAccessKey(s.w.actor(person, "guest"), { name: "Again", scopes: ["metrics:read"], expiresOn: inDays(30) })).rejects.toThrow();
  });

  it("asks a submit-only key for a note whatever the value is, so the question tells it nothing", async () => {
    const s = await setup();
    await s.w.patchMetric(s.m.id, { ask_note: "off_target_or_unusual", target_min: 10 });
    const reader = await s.key(s.ben, ["metrics:read", "values:submit"]);
    const blind = await s.key(s.ben, ["values:submit"]);
    const send = async (key: KeyActor, value: number) => submitObservation(key, s.m.slug, { value, ask_which_period: true, period: "this_month" }, quiet());
    expect(await send(reader, 20)).not.toHaveProperty("value_note_wanted");
    expect(await send(reader, 5)).toMatchObject({ value_note_wanted: true });
    for (const value of [21, 6]) expect(await send(blind, value)).toMatchObject({ value_note_wanted: true });
  });
});

