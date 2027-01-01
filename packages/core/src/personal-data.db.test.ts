// Download my data against the database (GLOSSARY: Personal Data Download): who may ask, and that the file holds neither
// other people's data nor Workspace content the person may no longer see.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAccessKey } from "./access-keys";
import { Forbidden } from "./actor";
import { db } from "./db";
import { DATA_DOWNLOADS_PER_HOUR, DataDownloadLimit, downloadMyData } from "./personal-data";
import { organisationIdOf, workspace } from "./test/db-fixtures";

const made: (() => Promise<unknown>)[] = [];
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 61).toString("base64"); });
afterAll(async () => { for (const undo of made.reverse()) await undo(); });

/** Gives a person a sign-in of their own, signed in unless `signIn` is false. */
async function account(personId: string, signIn = true) {
  const email = `me-${randomUUID().slice(0, 8)}@example.test`;
  const password = randomUUID();
  const { data, error } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  made.push(() => db().auth.admin.deleteUser(data.user!.id));
  await db().from("profiles").update({ auth_user_id: data.user!.id, email }).eq("id", personId);
  if (signIn) {
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    const { error: failed } = await client.auth.signInWithPassword({ email, password });
    if (failed) throw failed;
  }
  return email;
}
const get = async (personId: string) => {
  const { json } = await downloadMyData({ personId });
  return { json, file: JSON.parse(json) };
};

describe("downloadMyData", () => {
  it("holds their account-wide Delivery Preferences, and not another person's", async () => {
    const w = await workspace("Pref Space");
    made.push(w.cleanup);
    const me = await w.person("member");
    const other = await w.person("member");
    await account(me);
    await db().from("delivery_preferences").insert([
      { user_id: me, workspace_id: null, kind: "task", connector: "slack", position: 0 },
      { user_id: other, workspace_id: null, kind: "task", connector: "telegram", position: 0 },
    ]);
    made.push(async () => { await db().from("delivery_preferences").delete().in("user_id", [me, other]).is("workspace_id", null); });
    const { file, json } = await get(me);
    expect(file.you.whereMessagesGoEverywhere).toEqual([{ for: "task", channel: "slack", order: 0 }]);
    expect(json).not.toContain("telegram");
  });

  it("holds their own data and nothing they may not see or that is another person's", async () => {
    const w = await workspace("Seen Space");
    const gone = await workspace("Left Space Secretname");
    made.push(w.cleanup, gone.cleanup);
    const boss = await w.person("owner");
    await db().from("profiles").update({ name: "Zelda Quintrell" }).eq("id", boss);
    const me = await w.person("member");
    const email = await account(me);
    const open = await w.metric(me, { name: "My visible visits" });
    const lost = await w.metric(boss, { name: "Hidden margin" });
    await w.share(lost.id, me);
    await w.value(open.id, "2026-01-01", 41, me);
    await w.value(lost.id, "2026-01-01", 987654, me);
    await w.value(open.id, "2026-02-01", 555111, boss);
    const thread = await w.action({ metric_id: open.id, period_start: "2026-01-01", asker_id: boss, assignee_id: me, question: "Bosses private question" });
    await db().from("thread_messages").insert([
      { action_id: thread, author_id: me, body: "My own reply", workspace_id: w.id },
      { action_id: thread, author_id: boss, body: "Their secret reply", workspace_id: w.id },
    ]);
    // Asked by them: the asker keeps reading the Thread, so their words are theirs to have, without the Metric's name.
    await w.action({ metric_id: lost.id, period_start: "2026-01-01", asker_id: me, assignee_id: boss, question: "My question words" });
    // A reply in a Thread they can no longer read.
    const closedThread = await w.action({ metric_id: lost.id, period_start: "2026-02-01", asker_id: boss, assignee_id: boss });
    await db().from("thread_messages").insert({ action_id: closedThread, author_id: me, body: "Reply no longer readable", workspace_id: w.id });
    const delivery = async (kind: string, subject: string, body: string, over: Record<string, unknown> = {}) => {
      const { error } = await db().from("deliveries").insert({ connector: "email", recipient_id: me, sender_id: boss, kind, subject, body, workspace_id: w.id, ...over });
      expect(error).toBeNull();
    };
    await delivery("alert", "Alert on visits", `Zelda Quintrell changed it. Write to zelda@other.test or open https://x.test/f/tk-secret`, { alert_metric_id: open.id });
    await delivery("alert", "Hidden margin crossed", "Hidden margin is 987654", { alert_metric_id: lost.id });
    await delivery("reply", "Reply on visits", "Their secret reply", { action_id: thread });
    await w.unshare(lost.id, me);
    await gone.person("owner", { id: undefined });
    await db().from("memberships").insert({ workspace_id: gone.id, user_id: me, role: "member" });
    const old = await gone.metric(me, { name: "Old Secretname metric" });
    await gone.value(old.id, "2026-03-01", 246802, me);
    await gone.dropMember(me);
    const key = await createAccessKey(w.actor(me, "member"), { name: "My script", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });

    await db().from("own_powerpoints").insert({ id: randomUUID(), workspace_id: w.id, person_id: me, name: "My slides.pptx", content: "SlidesContent", bytes: 1 }).throwOnError();

    const { json, file } = await get(me);
    expect(json).toContain("My slides.pptx");
    expect(json).not.toContain("SlidesContent");
    expect(file.you.signIn.email).toBe(email);
    for (const own of ["My visible visits", "My own reply", "Alert on visits", "My script", "My question words", "Seen Space", "[another person] changed it"]) expect(json).toContain(own);
    for (const never of ["Hidden margin", "987654", "Reply no longer readable", "Secretname", "246802", "555111", "Zelda", "Quintrell", "zelda@other.test", "Their secret reply", "Bosses private question", "tk-secret", boss, key.secret]) expect(json).not.toContain(never);
    expect(json).not.toMatch(/secret_hash|workspace_id|enc:/);
    const here = file.workspaces.find((x: { workspace: string }) => x.workspace === "Seen Space");
    expect(here.values.map((v: { value?: number }) => v.value).filter((v: unknown) => v !== undefined).map(Number)).toEqual([41]);
    expect(here.values).toContainEqual({ date: expect.any(String), fact: "You submitted a value." });
    const left = file.workspaces.find((x: { youSeeIt: boolean }) => !x.youSeeIt);
    expect(left.workspace).toBe("Former Workspace 1");
    expect(left.values).toEqual([{ date: expect.any(String), fact: "You submitted a value." }]);

    // It is recorded, without anything of the file.
    const { data: events } = await db().from("installation_audit_events").select("kind, subject").eq("actor_id", me);
    expect(events).toEqual([{ kind: "person.data_downloaded", subject: me }]);
  });

  it("names the Metrics of an Analyze question only while they see all of them", async () => {
    const w = await workspace("Analyze Space");
    made.push(w.cleanup);
    const boss = await w.person("owner");
    const me = await w.person("member");
    await account(me);
    const mine = await w.metric(me, { name: "My visits" });
    const lost = await w.metric(boss, { name: "Hidden margin" });
    await db().from("analysis_answers").insert([
      { user_id: me, workspace_id: w.id, question: "correlation", metric_ids: [mine.id], slots: { first: [mine.id] }, settings: { value: 12 } },
      { user_id: me, workspace_id: w.id, question: "matrix", metric_ids: [mine.id, lost.id], slots: {}, settings: { value: 987654 } },
      { user_id: boss, workspace_id: w.id, question: "forecast", metric_ids: [lost.id], slots: {}, settings: {} },
    ]).throwOnError();
    const { file, json } = await get(me);
    const asked = file.workspaces.find((x: { workspace: string }) => x.workspace === "Analyze Space").questionsOnAnalyze;
    expect(asked).toEqual([
      { date: expect.any(String), question: "Does A move with B?", metrics: ["My visits"], inputs: { first: ["My visits"], value: 12 } },
      { date: expect.any(String), fact: "You asked a question on Analyze." },
    ]);
    for (const never of ["Hidden margin", "987654", "forecast"]) expect(json).not.toContain(never);
  });

  it("holds their own Ask Ziffr questions and counts, and never another person's", async () => {
    const w = await workspace("Ask Space");
    made.push(w.cleanup);
    const boss = await w.person("owner");
    const me = await w.person("member");
    await account(me);
    // The Metric was shared when the question was asked; access is gone now, and the answer must not come out with the download.
    const lost = await w.metric(boss, { name: "Hidden margin" });
    await w.share(lost.id, me);
    await w.unshare(lost.id, me);
    const words = (question: string) => JSON.stringify({ app: "slack", question, tools: ["list_metrics"], answer: "Hidden margin was 987654 last month", outcome: "answered" });
    await db().from("ask_log").insert([
      { id: randomUUID(), workspace_id: w.id, person_id: me, words: words("My own Ask question") },
      { id: randomUUID(), workspace_id: w.id, person_id: boss, words: words("Bosses Ask question") },
    ]).throwOnError();
    await db().from("ask_usage_days").insert([
      { workspace_id: w.id, person_id: me, day: "2027-01-05", provider: "anthropic", questions: 2, input_tokens: 70, output_tokens: 8, refusals: 1 },
      { workspace_id: w.id, person_id: boss, day: "2027-01-05", provider: "anthropic", questions: 9, input_tokens: 5, output_tokens: 5, refusals: 0 },
    ]).throwOnError();
    await db().from("ask_dialog_forgotten").insert([{ workspace_id: w.id, person_id: me, app: "slack", forgotten_at: "2027-01-06T10:00:00Z" }, { workspace_id: w.id, person_id: boss, app: "slack", forgotten_at: "2027-01-06T11:00:00Z" }]).throwOnError();
    const { json, file } = await get(me);
    const mine = file.workspaces.find((x: { workspace: string }) => x.workspace === "Ask Space");
    expect(mine.askZiffrForgotten).toEqual([{ app: "slack", date: "2027-01-06T10:00:00+00:00" }]);
    expect(mine.questionsToAskZiffr).toHaveLength(1);
    expect(mine.questionsToAskZiffr[0]).toMatchObject({ app: "slack", question: "My own Ask question", outcome: "answered" });
    expect(mine.questionsToAskZiffr[0]).not.toHaveProperty("answer");
    expect(json).not.toContain("987654");
    expect(mine.askZiffrCounts).toEqual([{ day: "2027-01-05", questions: 2, inputTokens: 70, outputTokens: 8, refusals: 1 }]);
    expect(json).not.toContain("Bosses Ask question");
  });

  it("an Organisation Block ends their sight: own records stay, no current names, also none shared after the block", async () => {
    const w = await workspace("Paused Space Lagoon");
    made.push(w.cleanup);
    const boss = await w.person("owner");
    const me = await w.person("member");
    await account(me);
    const mine = await w.metric(me, { name: "My own Metric Quokka" });
    await w.value(mine.id, "2026-01-01", 41, me);
    const org = await organisationIdOf(w.id);
    await db().from("organisation_blocks").insert({ organisation_id: org, person_id: me, blocked_by: boss }).throwOnError();
    const later = await w.metric(boss, { name: "Shared later Zebra" });
    await w.share(later.id, me);
    const blocked = (await get(me)).json;
    for (const never of ["Quokka", "Zebra", "Paused Space Lagoon"]) expect(blocked).not.toContain(never);
    expect(blocked).toContain("You submitted a value.");
    await db().from("organisation_blocks").delete().eq("organisation_id", org).eq("person_id", me).throwOnError();
    const back = (await get(me)).json;
    for (const again of ["Quokka", "Paused Space Lagoon"]) expect(back).toContain(again);
  });

  it("works without a Workspace, a few times an hour", async () => {
    const id = `t-${randomUUID()}`;
    await db().from("profiles").insert({ id, name: "Lone Person", role: "", color: "#000" });
    made.push(async () => db().from("profiles").delete().eq("id", id));
    await account(id);
    expect((await get(id)).file.workspaces).toEqual([]);
    for (let i = 1; i < DATA_DOWNLOADS_PER_HOUR; i++) await get(id);
    await expect(get(id)).rejects.toThrow(DataDownloadLimit);
  });

  it("refuses a key and someone who cannot sign in", async () => {
    const w = await workspace();
    made.push(w.cleanup);
    const me = await w.person("owner");
    await account(me);
    await expect(downloadMyData({ personId: me, key: { id: 1 } } as never)).rejects.toThrow(Forbidden);
    const contact = await w.contact({ email: "c@example.test" });
    await expect(downloadMyData({ personId: contact })).rejects.toThrow(Forbidden);
  });
});
