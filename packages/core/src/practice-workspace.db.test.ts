// Making a Practice Workspace, starting it over and deleting it, against the database (spec 0063; GLOSSARY: Practice
// Workspace): every real person, only their own, one each; it holds a copy of the demo with made-up people and sends nothing; the demo is only
// read; Start over deletes that one Workspace with its key and its people and can delete no other.
import { createAlert, deleteAlert, listMyAlerts, updateAlert } from "./alerts";
import { worthALook } from "./home-worth-a-look";
import { runAccountDeletion } from "./account-deletion";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { readDeck } from "./deck-read";
import { db, seedingDemo } from "./db";
import { markDemoSeedDone, readDemoState } from "./demo-reset";
import { PRACTICE_HELD } from "./practice";
import { madeUpPeriods } from "./practice-numbers";
import { JANUARY } from "./periods";
import { getMetrics } from "./workspace-data";
import { deletePracticeWorkspace, makePracticeWorkspace, offerPracticeWorkspaceAtSignIn, practiceWorkspaceState, practiceWorkspaceStatus, startOverPracticeWorkspace } from "./practice-workspace";
import { DEMO_WORKSPACE_ID } from "./team";
import { createPlace } from "./workspace-import";
import { workspace } from "./test/db-fixtures";
import { keyNumbers } from "./home-key-numbers";
import { openRows } from "./sealed-columns";
import { DemoReadOnly } from "./demo";
import { assertFeature, FeatureUnavailable } from "./feature-access";
import { correctValueNote, periodValueNotes, removeValueNote, writeValueNote } from "./value-notes";
import { workspaceToday } from "./workspace-clock";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeAll(async () => {
  process.env.ZIFFR_SECRETS_KEY ??= randomBytes(32).toString("base64");
  // The demo as supabase/seed.sql leaves it, whatever an earlier file in the shard did to it (the order changes with the shards): the copy is checked against it.
  for (const fn of ["demo_reset", "prototype_seed_history", "prototype_seed_pins", "prototype_seed_close", "prototype_seed_fill_in", "prototype_seed_calculation_notes", "prototype_seed_metric_words", "prototype_seed_goals", "prototype_seed_home_pins", "prototype_seed_dashboard_intros", "prototype_seed_metric_threads", "prototype_seed_value_notes", "prototype_seed_alerts", "prototype_seed_showcase"]) {
    expect((await db().rpc(fn, fn === "demo_reset" ? { min_gap: "0 seconds" } : {})).error, fn).toBeNull();
  }
  await markDemoSeedDone(Number((await readDemoState())?.generation));
}, 180_000);
afterAll(() => { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

/** A person with a sign-in and an ordinary Workspace of their own (not an Installation Admin unless asked); whatever
 * Practice Workspace they end up with is deleted after the test. */
async function person(admin = false, role: "owner" | "member" | "guest" = "owner") {
  const w = await workspace("Home"); cleanups.push(w.cleanup);
  const id = await w.person(role, { email: `admin-${randomUUID().slice(0, 8)}@example.test`, signIn: true });
  if (admin) await db().from("installation_admins").insert({ person_id: id }).throwOnError();
  cleanups.unshift(async () => {
    const { data } = await db().from("workspaces").select("id").eq("practice_for", id).maybeSingle();
    if (data) await db().rpc("delete_practice_workspace", { p_workspace: data.id, p_person: id });
    await db().from("installation_admins").delete().eq("person_id", id);
  });
  return { w, id, actor: { personId: id } };
}

/** How much the demo holds of each kind, to see that nothing changed it. */
async function demoCounts(): Promise<Record<string, number>> {
  const tables = ["metrics", "observations", "dashboards", "widgets", "decks", "workflows", "shares", "memberships", "groups", "themes", "deliveries", "versions", "audit_events", "tokens", "dashboard_snapshots"];
  const counts: Record<string, number> = Object.fromEntries(await Promise.all(tables.map(async (t) => [t, await count(t, DEMO_WORKSPACE_ID)] as const)));
  // The file the copy goes through cannot carry a formula with change() or prev() (Revenue growth), so the copy leaves
  // such a Metric out: it is not a Metric the copy is expected to hold.
  const { data: formulas } = await db().from("metrics").select("formula").eq("workspace_id", DEMO_WORKSPACE_ID).not("formula", "is", null);
  const uncarried = (formulas ?? []).filter((m) => /\b(?:change|prev)\s*\(/.test(String(m.formula))).length;
  // A deck Ziffr made is not in the file (a Workspace Export leaves it out); the copy makes it again (practice-copy.ts).
  return { ...counts, metrics: counts.metrics - uncarried };
}
const count = async (table: string, ws: string) => (await db().from(table).select("*", { count: "exact", head: true }).eq("workspace_id", ws)).count ?? 0;

// Hosted Ziffr: Ziffr Cloud's key is set, so a person's plan decides (the other tests run without it, where every feature is on).
describe("making a Practice Workspace where plans apply", () => {
  beforeEach(() => { process.env.ZIFFR_CLOUD_KEY = "k".repeat(40); });
  afterEach(() => { delete process.env.ZIFFR_CLOUD_KEY; vi.restoreAllMocks(); });

  it("makes and starts over the whole copy for a person with no plan, and opens no gate elsewhere", async () => {
    const { actor, id, w } = await person();
    const errors = vi.spyOn(console, "error");
    const ratings = async (ws: string) => (await db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("kind", "rating")).count;
    const tiles = async (ws: string) => (await db().from("widgets").select("id", { count: "exact", head: true }).eq("workspace_id", ws).like("template", "goal%")).count;
    const whole = async (made: string) => {
      expect(await ratings(made)).toBe(await ratings(DEMO_WORKSPACE_ID));
      expect(await tiles(made)).toBe(await tiles(DEMO_WORKSPACE_ID));
      // Every part that is added after the import logs its failure and is left out: none may.
      expect(errors.mock.calls.map((c) => c.join(" ")).filter((l) => /Nordwind Workspace|could not be|not part of your plan/.test(l))).toEqual([]);
      await expect(assertFeature({ personId: id, workspaceId: made, role: "owner" }, "goals_ratings")).resolves.toBeTruthy();
    };
    const made = await makePracticeWorkspace(actor);
    await whole(made);
    await whole(await startOverPracticeWorkspace(actor, made));
    // The person's ordinary Workspace still follows their plan.
    await expect(assertFeature({ personId: id, workspaceId: w.id, role: "owner" }, "goals_ratings")).rejects.toBeInstanceOf(FeatureUnavailable);
  });
});

describe("making a Practice Workspace", () => {
  it("is for the person's own only, never for a Guest, a made-up person or someone with no sign-in", async () => {
    const guest = await person(false, "guest");
    await expect(practiceWorkspaceState(guest.actor)).rejects.toBeInstanceOf(Forbidden);
    await expect(makePracticeWorkspace(guest.actor)).rejects.toBeInstanceOf(Forbidden);
    const { w } = await person();
    const noLogin = await w.person("member");
    await expect(makePracticeWorkspace({ personId: noLogin })).rejects.toBeInstanceOf(Forbidden);
    await expect(makePracticeWorkspace({ personId: "" })).rejects.toBeInstanceOf(Forbidden);
    // Nobody else's: another person cannot start over or delete a Practice Workspace, and a plain Workspace is no target.
    const a = await person();
    const b = await person();
    const made = await makePracticeWorkspace(a.actor);
    await expect(startOverPracticeWorkspace(b.actor, made)).rejects.toBeInstanceOf(Forbidden);
    await expect(deletePracticeWorkspace(b.actor, made)).rejects.toBeInstanceOf(Forbidden);
    for (const not of [a.w.id, DEMO_WORKSPACE_ID, randomUUID(), "x"]) await expect(deletePracticeWorkspace(a.actor, not)).rejects.toBeInstanceOf(Forbidden);
    expect((await db().from("workspaces").select("id").in("id", [made, a.w.id])).data).toHaveLength(2);
    expect((await practiceWorkspaceState(b.actor)).workspace).toBeNull();
  });
  it("is offered to a Free-plan person and from a Trial Workspace, deletes on request and is not made again by itself", async () => {
    const { actor, w, id } = await person();
    await w.trial("2099-01-01");
    expect((await practiceWorkspaceState(actor)).refused).toBeNull();
    // Signing in makes one once.
    await offerPracticeWorkspaceAtSignIn(actor);
    const { data: first } = await db().from("workspaces").select("id").eq("practice_for", id).single();
    // Twice at once or later makes no second one.
    await Promise.all([offerPracticeWorkspaceAtSignIn(actor), offerPracticeWorkspaceAtSignIn(actor)]);
    expect((await db().from("workspaces").select("id").eq("practice_for", id)).data).toEqual([first]);
    // A Practice Workspace is not counted as the person's Workspace for plan limits (it is no Trial and no Workspace of an Organisation pool).
    expect((await db().from("workspaces").select("trial_ends_at").eq("id", first!.id).single()).data?.trial_ends_at).toBeNull();
    await deletePracticeWorkspace(actor, first!.id);
    expect((await db().from("workspaces").select("id").eq("practice_for", id)).data).toEqual([]);
    expect((await db().from("workspaces").select("id").eq("id", w.id)).data).toHaveLength(1);
    // Deleted by choice: signing in again makes none; the person may make one again.
    await offerPracticeWorkspaceAtSignIn(actor);
    expect((await db().from("workspaces").select("id").eq("practice_for", id)).data).toEqual([]);
    const again = await makePracticeWorkspace(actor);
    expect((await practiceWorkspaceState(actor)).workspace).toMatchObject({ id: again, ready: true });
  });
  it("is not offered on a demo-only Installation or to a Guest at sign-in", async () => {
    const { actor } = await person();
    process.env.ZIFFR_DEMO_ONLY = "1";
    try {
      await expect(makePracticeWorkspace(actor)).rejects.toThrow(/takes no new Workspaces/);
      await offerPracticeWorkspaceAtSignIn(actor);
    } finally {
      delete process.env.ZIFFR_DEMO_ONLY;
    }
    const guest = await person(false, "guest");
    await offerPracticeWorkspaceAtSignIn(guest.actor);
    expect((await db().from("workspaces").select("id").in("practice_for", [actor.personId, guest.id])).data).toEqual([]);
  });
  it("copies the demo with made-up people, sends nothing, reads the demo only, and starts over", async () => {
    const demo = await demoCounts();
    const { actor, id: me, w } = await person();
    const made = await makePracticeWorkspace(actor);
    const { data: row } = await db().from("workspaces").select("name, practice_for, importing_at").eq("id", made).single();
    expect(row).toEqual({ name: "Nordwind Demo", practice_for: me, importing_at: null });
    expect((await practiceWorkspaceState(actor)).workspace).toMatchObject({ id: made, ready: true });
    await expect(makePracticeWorkspace(actor)).rejects.toThrow(/already/);

    // The demo's company: its Metrics with history, dashboards, decks, Workflows, Themes and people.
    const counts = Object.fromEntries(await Promise.all(["metrics", "observations", "dashboards", "decks", "workflows", "themes", "memberships", "shares"].map(async (t) => [t, await count(t, made)] as const)));
    expect(counts.metrics).toBe(demo.metrics);
    expect(counts.observations).toBeGreaterThan(demo.observations * 0.9);
    for (const t of ["dashboards", "decks", "workflows", "memberships"]) expect([t, counts[t]]).toEqual([t, demo[t]]);
    expect(counts.shares).toBeGreaterThan(0);
    // Every deck of the copy is one Ziffr makes, and opens for its owner with slides (the file carries none: practice-copy.ts makes them).
    const copiedDecks = (await db().from("decks").select("id, made").eq("workspace_id", made)).data ?? [];
    expect(copiedDecks.every((d) => d.made === true)).toBe(true);
    for (const d of copiedDecks) expect((await readDeck({ personId: me, workspaceId: made, role: "owner" }, d.id as number)).deck.description.slides.length).toBeGreaterThan(1);

    // The demo's Goals: its Rating Metrics and the Goals dashboard with all its widgets come along.
    const goalsOf = async (ws: string) => {
      const { data: dash } = await db().from("dashboards").select("id").eq("workspace_id", ws).eq("name", "Goals").maybeSingle();
      const { count: widgets } = dash ? await db().from("widgets").select("id", { count: "exact", head: true }).eq("dashboard_id", dash.id) : { count: 0 };
      const { count: ratings } = await db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("kind", "rating");
      return { dashboard: Boolean(dash), widgets: widgets ?? 0, ratings: ratings ?? 0 };
    };
    const demoGoals = await goalsOf(DEMO_WORKSPACE_ID);
    expect(demoGoals).toEqual({ dashboard: true, widgets: expect.any(Number), ratings: 5 });
    expect(await goalsOf(made)).toEqual(demoGoals);

    // Every demo dashboard explains itself, and the copy carries each introduction over.
    const introsOf = async (ws: string) => {
      const { data } = await db().from("dashboards").select("id, name, intro").eq("workspace_id", ws).order("name");
      return Object.fromEntries((await openRows("dashboards", ws, data)).map((d) => [String(d.name), String(d.intro ?? "")]));
    };
    const demoIntros = await introsOf(DEMO_WORKSPACE_ID);
    for (const [name, intro] of Object.entries(demoIntros)) expect(intro.trim().length, name).toBeGreaterThan(20);
    expect(await introsOf(made)).toEqual(demoIntros);

    // Every Metric, Ratings included, shows a Thread and about half a Task, in the demo and in the copy, by made-up people only, and nothing is sent.
    const discussion = async (ws: string) => {
      const { data: metrics } = await db().from("metrics").select("id").eq("workspace_id", ws);
      const { data: acts } = await db().from("actions").select("metric_id, kind, due_date, status, asker_id, assignee_id").eq("workspace_id", ws).is("purpose", null).not("metric_id", "is", null);
      const threads = new Set((acts ?? []).filter((x) => x.kind === "question").map((x) => Number(x.metric_id)));
      const tasks = (acts ?? []).filter((x) => x.kind === "task");
      const withValues = new Set(((await db().from("observations").select("metric_id").eq("workspace_id", ws)).data ?? []).map((o) => Number(o.metric_id)));
      const bare = (metrics ?? []).filter((m) => withValues.has(Number(m.id)) && !threads.has(Number(m.id))).length;
      return { bare, tasks: tasks.length, open: tasks.filter((x) => x.status === "open" && x.due_date).length, threads: threads.size, people: new Set((acts ?? []).flatMap((x) => [String(x.asker_id), String(x.assignee_id)])) };
    };
    const demoTalk = await discussion(DEMO_WORKSPACE_ID);
    const copyTalk = await discussion(made);
    expect(demoTalk.bare).toBe(0);
    expect(demoTalk.tasks).toBeGreaterThan(5);
    expect(copyTalk.bare).toBe(0);
    // One open Task more than the demo: the one addressed to the person themself (practice-involve).
    expect(copyTalk).toMatchObject({ threads: demoTalk.threads, tasks: demoTalk.tasks + 1, open: demoTalk.open + 1 });
    const { data: strangers } = await db().from("profiles").select("id, made_up_in").in("id", [...copyTalk.people]);
    // Only made-up people and the person the Workspace is for (whose messages stay in the Outbox, below).
    for (const p of strangers ?? []) if (p.id !== me) expect(p.made_up_in, String(p.id)).toBe(made);

    // Annual progress works in the copy: from the start of the previous fiscal year, with targets to the end of this one.
    const today = await workspaceToday(made);
    const copied = await getMetrics(made);
    // A Rating (a check-in, not a figure over a year) has no annual progress to make up.
    for (const m of copied.filter((x) => !x.formula && x.kind !== "rating")) {
      const first = async (table: string, ascending: boolean) => (await db().from(table).select("period_start").eq("metric_id", m.id).order("period_start", { ascending }).limit(1)).data?.[0]?.period_start as string | undefined;
      const span = madeUpPeriods(m.period, today, JANUARY);
      if (await first("observations", true)) expect([m.name, (await first("observations", true))! <= span[0]]).toEqual([m.name, true]);
      // A Metric the demo gives targets of its own keeps just those, so it ends where the demo's end (a Demo Reset seeds
      // them to a different month than the migration's seed); any other is made up to the end of this year.
      const { data: own } = await db().from("metrics").select("id").eq("workspace_id", DEMO_WORKSPACE_ID).eq("name", m.name).maybeSingle();
      const demoEnd = own ? ((await db().from("series_values").select("period_start").eq("metric_id", own.id).eq("kind", "target").order("period_start", { ascending: false }).limit(1)).data?.[0]?.period_start as string | undefined) : undefined;
      const wanted = demoEnd ?? madeUpPeriods(m.period, today, JANUARY, true).at(-1)!;
      if (m.polarity !== "target") expect([m.name, (await first("series_values", false))! >= wanted]).toEqual([m.name, true]);
    }

    // Everyone but the maker is made up, with an address that cannot be routed and no sign-in; nobody is a demo person.
    const { data: members } = await db().from("memberships").select("user_id, role, profiles(email, auth_user_id, made_up_in)").eq("workspace_id", made);
    const demoPeople = new Set(((await db().from("memberships").select("user_id").eq("workspace_id", DEMO_WORKSPACE_ID)).data ?? []).map((m) => m.user_id));
    for (const m of members ?? []) {
      expect(demoPeople.has(m.user_id)).toBe(false);
      const p = m.profiles as unknown as { email: string; auth_user_id: string | null; made_up_in: string | null };
      if (m.user_id === me) expect([m.role, p.made_up_in]).toEqual(["owner", null]);
      else expect(p).toEqual({ email: expect.stringMatching(/@practice\.invalid$/), auth_user_id: null, made_up_in: made });
    }
    // No Workflow names anybody who is not in it.
    const inside = new Set((members ?? []).map((m) => m.user_id as string));
    const { data: flows } = await db().from("workflows").select("config").eq("workspace_id", made);
    const approvers = (flows ?? []).flatMap((f) => (f.config as { steps: { type: string; approvers?: string[] }[] }).steps.flatMap((s) => (s.type === "approve" ? s.approvers ?? [] : [])));
    expect(approvers.length).toBeGreaterThan(0);
    expect(approvers.filter((a) => !inside.has(a))).toEqual([]);

    // What would have been sent is in the Outbox, and nothing left.
    const { data: deliveries } = await db().from("deliveries").select("mail_state, sent_at, last_error").eq("workspace_id", made);
    expect(deliveries!.length).toBeGreaterThan(0);
    for (const d of deliveries!) expect(d).toMatchObject({ mail_state: "outbox", sent_at: null });
    // Held because it is a Practice Workspace; one that no allowed way could reach says that instead, as anywhere.
    expect(deliveries!.map((d) => d.last_error)).toContain(PRACTICE_HELD);
    expect(await demoCounts()).toEqual(demo);

    // Start over: only the one confirmed, only one's own.
    const other = await person();
    await expect(startOverPracticeWorkspace(other.actor, made)).rejects.toBeInstanceOf(Forbidden);
    for (const not of [w.id, DEMO_WORKSPACE_ID, randomUUID(), "x"]) await expect(startOverPracticeWorkspace(actor, not)).rejects.toBeInstanceOf(Forbidden);
    const madeUp = [...inside].filter((p) => p !== me);
    // No Webhook is copied, and the database refuses a new one: nothing leaves a Practice Workspace.
    expect(await count("webhooks", made)).toBe(0);
    const hook = await db().from("webhooks").insert({ id: randomUUID(), workspace_id: made, name: "Mine", url: "https://example.org/hook", secret: "whsec_x", events: [], created_by: me });
    expect(hook.error?.message).toContain("practice_refused");
    expect(await count("webhooks", made)).toBe(0);
    await db().from("practice_ways").insert({ workspace_id: made, way: "telegram" });
    const fresh = await startOverPracticeWorkspace(actor, made);
    expect(fresh).not.toBe(made);
    expect((await db().from("workspaces").select("id").eq("id", made)).data).toEqual([]);
    expect((await db().from("workspace_keys").select("version").eq("workspace_id", made)).data).toEqual([]);
    expect((await db().from("profiles").select("id").in("id", madeUp)).data).toEqual([]);
    expect((await db().from("profiles").select("id").eq("id", me)).data).toHaveLength(1);
    expect(await count("metrics", fresh)).toBe(demo.metrics);
    expect([await count("webhooks", fresh), await count("practice_ways", fresh)]).toEqual([0, 0]);
    expect(await demoCounts()).toEqual(demo);
  });
});

describe("what a Practice Workspace copies of the demo's Threads, Tasks and Goals", () => {
  it("is only what the seed made", async () => {
    const demo = DEMO_WORKSPACE_ID;
    const { data: seededThread } = await db().from("thread_messages").select("action_id, author_id").eq("workspace_id", demo).order("id").limit(1).single().throwOnError();
    const { data: asked } = await db().from("actions").select("metric_id, period_start, asker_id, assignee_id").eq("id", seededThread!.action_id).single().throwOnError();
    const { data: goals } = await db().from("dashboards").select("id").eq("workspace_id", demo).eq("name", "Goals").single().throwOnError();
    const { data: widget } = await db().from("widgets").select("template, metric_ids, settings, owner_id").eq("dashboard_id", goals!.id).limit(1).single().throwOnError();
    const own = { workspace_id: demo, metric_id: asked!.metric_id, period_start: asked!.period_start, asker_id: asked!.asker_id, assignee_id: asked!.assignee_id };
    // Added after the seed recorded its rows, so not listed, as a visit's own are not.
    await seedingDemo(async () => {
      const { data: question } = await db().from("actions").insert({ ...own, question: "Visitor question", kind: "question", status: "open" }).select("id").single().throwOnError();
      cleanups.push(() => seedingDemo(async () => void (await db().from("actions").delete().eq("id", question!.id))));
      const { data: reply } = await db().from("thread_messages").insert({ workspace_id: demo, action_id: seededThread!.action_id, author_id: seededThread!.author_id, body: "Visitor reply" }).select("id").single().throwOnError();
      cleanups.push(() => seedingDemo(async () => void (await db().from("thread_messages").delete().eq("id", reply!.id))));
      const { data: added } = await db().from("widgets").insert({ ...widget!, workspace_id: demo, dashboard_id: goals!.id, title: "Visitor widget", saved: false, x: 0, y: 99, w: 4, h: 2 }).select("id").single().throwOnError();
      cleanups.push(() => seedingDemo(async () => void (await db().from("widgets").delete().eq("id", added!.id))));
    });

    const { actor } = await person();
    const made = await makePracticeWorkspace(actor);
    const read = async (table: "actions" | "thread_messages" | "widgets", columns: string) =>
      openRows(table, made, (await db().from(table).select(columns).eq("workspace_id", made).throwOnError()).data as unknown as Record<string, unknown>[]);
    const questions = (await read("actions", "id, question")).map((a) => String(a.question));
    const replies = (await read("thread_messages", "id, body")).map((m) => String(m.body));
    const titles = (await read("widgets", "id, title")).map((w) => String(w.title));
    expect(questions.length).toBeGreaterThan(5);
    expect(replies.length).toBeGreaterThan(5);
    expect(titles.length).toBeGreaterThan(5);
    expect(questions).not.toContain("Visitor question");
    expect(replies).not.toContain("Visitor reply");
    expect(titles).not.toContain("Visitor widget");
  });
});

describe("the demo's Value Notes", () => {
  const demo = DEMO_WORKSPACE_ID;
  const notesIn = async (ws: string) => openRows("value_notes", ws, (await db().from("value_notes").select("id, metric_id, period_start, words, author_id").eq("workspace_id", ws).order("id").throwOnError()).data as unknown as Record<string, unknown>[]);

  it("are seeded once, and a visit can neither write, correct nor remove one", async () => {
    const seeded = await notesIn(demo);
    expect(seeded.length).toBeGreaterThanOrEqual(12);
    expect((await db().rpc("prototype_seed_value_notes")).error).toBeNull();
    expect(await notesIn(demo)).toEqual(seeded);
    const note = seeded[0]!;
    const sara = { personId: "sara", workspaceId: demo, role: "owner" as const };
    // A seeded note stands on its value, so it is read.
    const owner = (await db().from("metrics").select("owner_id").eq("id", Number(note.metric_id)).single().throwOnError()).data!.owner_id as string;
    const read = await periodValueNotes({ personId: owner, workspaceId: demo, role: "member" }, Number(note.metric_id), String(note.period_start));
    expect(read!.current.map((n) => n.words)).toEqual([note.words]);
    expect([read!.mayWrite, read!.current[0]!.mayCorrect, read!.current[0]!.mayRemove]).toEqual([false, false, false]);
    await expect(writeValueNote(sara, { metricId: Number(note.metric_id), period: String(note.period_start), words: "Visitor note" })).rejects.toBeInstanceOf(DemoReadOnly);
    await expect(correctValueNote(sara, Number(note.id), "Visitor words")).rejects.toBeInstanceOf(DemoReadOnly);
    await expect(removeValueNote(sara, Number(note.id))).rejects.toBeInstanceOf(DemoReadOnly);
    // The database itself refuses too, whatever the code asks of it.
    await expect((async () => await db().from("value_notes").update({ words: "Visitor words" }).eq("id", Number(note.id)).throwOnError())()).rejects.toBeInstanceOf(DemoReadOnly);
    expect(await notesIn(demo)).toEqual(seeded);
  });

  it("are copied into a Practice Workspace under its own key, on its values, by its made-up people", async () => {
    const seeded = await notesIn(demo);
    const { actor } = await person();
    const made = await makePracticeWorkspace(actor);
    const copied = await notesIn(made);
    expect(copied.map((n) => n.words).sort()).toEqual(seeded.map((n) => n.words).sort());
    expect(copied.filter((n) => seeded.some((d) => d.author_id === n.author_id))).toEqual([]);
    const raw = (await db().from("value_notes").select("words").eq("workspace_id", made).throwOnError()).data!;
    expect(raw.filter((r) => seeded.some((d) => d.words === r.words))).toEqual([]);
    for (const note of copied) {
      const owner = (await db().from("metrics").select("owner_id").eq("id", Number(note.metric_id)).single().throwOnError()).data!.owner_id as string;
      const read = await periodValueNotes({ personId: owner, workspaceId: made, role: "member" }, Number(note.metric_id), String(note.period_start));
      expect(read?.current.map((n) => n.words), String(note.words)).toEqual([note.words]);
    }
    const { data: charted } = await db().from("widgets").select("id").eq("workspace_id", made).eq("settings->>showNotes", "chart").throwOnError();
    expect(charted).toHaveLength(2);
  });
});

describe("the demo's Alerts", () => {
  const demo = DEMO_WORKSPACE_ID;
  const alertsIn = async (ws: string) => (await db().from("alerts").select("id, person_id, metric_id, kind, state, webhook_ids").eq("workspace_id", ws).order("id").throwOnError()).data!;

  it("are seeded once, show on Home for every made-up person, send nothing, and a visit can neither make, change nor delete one", async () => {
    const seeded = await alertsIn(demo);
    expect((await db().rpc("prototype_seed_alerts")).error).toBeNull();
    expect(await alertsIn(demo)).toEqual(seeded);
    for (const personId of ["sara", "ben", "anna", "mia", "tom"]) {
      const actor = { personId, workspaceId: demo, role: personId === "sara" ? ("owner" as const) : ("member" as const) };
      const fired = (await listMyAlerts(actor)).filter((a) => a.state === "fired");
      expect(fired.length, personId).toBeGreaterThanOrEqual(1);
      expect((await worthALook(actor)).items.filter((i) => i.kind === "alert").length, personId).toBe(fired.length);
    }
    const sara = { personId: "sara", workspaceId: demo, role: "owner" as const };
    const mine = (await listMyAlerts(sara))[0]!;
    await expect(createAlert(sara, { metricId: mine.metric.id, condition: { kind: "below", value: "1" } })).rejects.toBeInstanceOf(DemoReadOnly);
    await expect(updateAlert(sara, mine.id, { paused: true })).rejects.toBeInstanceOf(DemoReadOnly);
    await expect(deleteAlert(sara, mine.id)).rejects.toBeInstanceOf(DemoReadOnly);
    expect(seeded.filter((a) => a.webhook_ids.length)).toEqual([]);
    expect((await db().from("deliveries").select("id").eq("workspace_id", demo).eq("kind", "alert").throwOnError()).data).toEqual([]);
  });

  it("of the demo's Owner become the new person's own in a Practice Workspace, one fired, nothing sent", async () => {
    const { actor } = await person();
    const made = await makePracticeWorkspace(actor);
    const copied = await alertsIn(made);
    expect(copied.map((a) => [a.person_id, a.state]).sort()).toEqual([[actor.personId, "armed"], [actor.personId, "armed"], [actor.personId, "fired"]]);
    const mine = await listMyAlerts({ personId: actor.personId, workspaceId: made, role: "owner" });
    expect(mine).toHaveLength(3);
    expect((await worthALook({ personId: actor.personId, workspaceId: made, role: "owner" })).items.filter((i) => i.kind === "alert")).toHaveLength(1);
    expect((await db().from("deliveries").select("id").eq("workspace_id", made).eq("kind", "alert").throwOnError()).data).toEqual([]);
    expect((await db().from("webhook_sends").select("id").eq("workspace_id", made).throwOnError()).data).toEqual([]);
  });
});

describe("the demo's Pinned Metrics", () => {
  it("are seven, seeded once, two of them Ratings sharing a card (six cards), and become the new person's own in a Practice Workspace", async () => {
    expect((await db().rpc("prototype_seed_home_pins")).error).toBeNull();
    const sara = { personId: "sara", workspaceId: DEMO_WORKSPACE_ID, role: "owner" as const };
    const demo = await keyNumbers(sara);
    expect(demo.heading).toBe("pinned");
    expect(demo.rows.map((r) => r.widget.template)).toEqual(["bars", "progress", "gauge", "control", "control", "bars"]);
    const { actor } = await person();
    const made = await makePracticeWorkspace(actor);
    const mine = await keyNumbers({ personId: actor.personId, workspaceId: made, role: "owner" });
    expect(mine.heading).toBe("pinned");
    expect(mine.rows.map((r) => [r.name, r.widget.template])).toEqual(demo.rows.map((r) => [r.name, r.widget.template]));
  });
});

describe("a Practice Workspace and the limits and the erasure of its person", () => {
  it("holds at most the demo's Metric count plus a margin, whatever the plan", async () => {
    const p = await workspace("Practice", { practice: true }); cleanups.push(p.cleanup);
    const owner = await p.person("owner", { id: p.practiceFor! });
    const { count: demo } = await db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", DEMO_WORKSPACE_ID);
    let made = 0, refused = false;
    for (let i = 0; i < (demo ?? 0) + 40 && !refused; i++) {
      try { await p.metric(owner); made++; } catch { refused = true; }
    }
    expect(refused).toBe(true);
    expect(made).toBe((demo ?? 0) + 25);
  });

  it("is not made for a person whose account deletion is confirmed, and goes with the account", async () => {
    const { actor, id, w } = await person(false, "member");
    await w.person("owner"); // someone else takes over the Workspace they leave
    await db().from("account_deletions").insert({ person_id: id, code_hash: "0".repeat(64), code_expires_at: new Date().toISOString(), path: "now", confirmed_at: new Date().toISOString(), run_at: new Date(Date.now() - 1000).toISOString() }).throwOnError();
    await offerPracticeWorkspaceAtSignIn(actor);
    expect((await db().from("workspaces").select("id").eq("practice_for", id)).data).toEqual([]);
    await expect(makePracticeWorkspace(actor)).rejects.toThrow(/waiting to be deleted/);
    // One made before the request goes first, and does not make the person an Owner who blocks the deletion.
    await db().from("account_deletions").delete().eq("person_id", id);
    await makePracticeWorkspace(actor);
    await db().from("account_deletions").insert({ person_id: id, code_hash: "0".repeat(64), code_expires_at: new Date().toISOString(), path: "later", confirmed_at: new Date().toISOString(), run_at: new Date(Date.now() - 1000).toISOString() }).throwOnError();
    expect(await runAccountDeletion(id)).toBe("erased");
    expect((await db().from("workspaces").select("id").eq("practice_for", id)).data).toEqual([]);
  });
});

describe("the database step that deletes", () => {
  it("deletes only the Practice Workspace made for the person it is asked for", async () => {
    const home = await workspace("Acme"); cleanups.push(home.cleanup);
    const owner = await home.person("owner");
    const p = await workspace("Practice", { practice: true }); cleanups.push(p.cleanup);
    const me = await p.person("owner", { id: p.practiceFor! });
    const ann = await p.madeUp("member");
    // Values with a Breakdown and their history go with it (#1280).
    const m = await p.metric(me, { name: "Sales" });
    const value = await p.value(m.id, "2026-10-01", 5, ann);
    await db().from("breakdown_rows").insert({ observation_id: value, label: "Germany", value: 5, position: 0 }).throwOnError();
    const asked: [string, string][] = [[home.id, owner], [home.id, me], [p.id, owner], [DEMO_WORKSPACE_ID, "sara"], [DEMO_WORKSPACE_ID, me], [randomUUID(), me]];
    for (const [ws, person] of asked) expect((await db().rpc("delete_practice_workspace", { p_workspace: ws, p_person: person })).data).toBe(false);
    expect((await db().from("workspaces").select("id").in("id", [home.id, p.id, DEMO_WORKSPACE_ID])).data).toHaveLength(3);
    expect((await db().rpc("delete_practice_workspace", { p_workspace: p.id, p_person: me })).data).toBe(true);
    expect((await db().from("workspaces").select("id").eq("id", p.id)).data).toEqual([]);
    expect((await db().from("profiles").select("id").eq("id", me)).data).toHaveLength(1);
    expect((await db().from("breakdown_rows").select("id").eq("workspace_id", p.id)).data).toEqual([]);
  });
});

describe("practiceWorkspaceStatus", () => {
  it("tells a person whether their own is ready or stale, and nothing of anyone else's", async () => {
    const { id, actor } = await person();
    const other = await person();
    expect(await practiceWorkspaceStatus(id)).toBeNull();
    const made = await makePracticeWorkspace(actor);
    expect(await practiceWorkspaceStatus(id)).toEqual({ id: made, ready: true, stale: false });
    // Being made now, then for longer than the stale limit.
    await db().from("workspaces").update({ importing_at: new Date().toISOString() }).eq("id", made).throwOnError();
    expect(await practiceWorkspaceStatus(id)).toEqual({ id: made, ready: false, stale: false });
    await db().from("workspaces").update({ importing_at: new Date(Date.now() - 20 * 60_000).toISOString() }).eq("id", made).throwOnError();
    expect(await practiceWorkspaceStatus(id)).toEqual({ id: made, ready: false, stale: true });
    expect(await practiceWorkspaceStatus(other.id)).toBeNull();
    await db().from("workspaces").update({ importing_at: null }).eq("id", made).throwOnError();
  });
});

describe("a server that does not offer the demo, whose demo was never filled", () => {
  const demoMetrics = () => count("metrics", DEMO_WORKSPACE_ID);
  const emptyDemo = async () => {
    await seedingDemo(async () => { await db().from("workspaces").delete().eq("id", DEMO_WORKSPACE_ID).throwOnError(); });
    expect(await demoMetrics()).toBe(0);
  };
  const practiceOf = async (id: string) => (await db().from("workspaces").select("id, organisation_id").eq("practice_for", id).maybeSingle()).data;
  /** A Practice Workspace as it was left when the demo held nothing: what making one writes, and no more. */
  const emptyPractice = async (id: string) => {
    const made = await createPlace(id, { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.0.0", exportedAt: "2026-01-01T00:00:00Z", workspace: { name: "Nordwind Demo" } }, id);
    await db().from("workspaces").update({ importing_at: null }).eq("id", made).throwOnError();
    return made;
  };

  it("is filled at sign-in, once for two at once, and stays closed to visitors", async () => {
    await emptyDemo();
    const [a, b] = [await person(), await person()];
    await Promise.all([offerPracticeWorkspaceAtSignIn(a.actor), offerPracticeWorkspaceAtSignIn(b.actor)]);
    expect(await demoMetrics()).toBeGreaterThan(0);
    for (const p of [a, b]) expect(await count("metrics", (await practiceOf(p.id))!.id)).toBeGreaterThan(0);
    expect((await db().from("demo_state").select("open_to_visitors").single()).data?.open_to_visitors).toBe(false);
  });

  it("replaces a Practice Workspace made while the demo was empty at the next sign-in, and only such a one", async () => {
    const p = await person();
    const empty = { id: await emptyPractice(p.id) };
    await offerPracticeWorkspaceAtSignIn(p.actor);
    const filled = (await practiceOf(p.id))!.id;
    expect(filled).not.toBe(empty!.id);
    expect(await count("metrics", filled)).toBeGreaterThan(0);
    await offerPracticeWorkspaceAtSignIn(p.actor);
    expect((await practiceOf(p.id))!.id).toBe(filled);
    const events = await db().from("installation_audit_events").select("actor_id").eq("kind", "practice_workspace.removed").eq("subject", empty.id);
    expect(events.data).toEqual([{ actor_id: p.id }]);
  });

  it("keeps an empty one that anything was put into", async () => {
    await emptyDemo();
    const p = await person();
    const kept = await emptyPractice(p.id);
    const about = { p_workspace: kept, p_person: p.id, p_name: "Nordwind Demo" };
    const untouched = async () => (await db().rpc("practice_workspace_untouched", about).throwOnError()).data;
    expect(await untouched()).toBe(true);
    const theme = (await db().from("themes").select("id, name").eq("workspace_id", kept).single()).data!;
    const additions: [string, () => PromiseLike<unknown>, () => PromiseLike<unknown>][] = [
      ["a saved Theme", () => db().from("themes").update({ updated_at: new Date(Date.now() + 1000).toISOString() }).eq("id", theme.id).throwOnError(), async () => {
        const made = (await db().from("themes").select("created_at").eq("id", theme.id).single()).data!.created_at;
        await db().from("themes").update({ updated_at: made }).eq("id", theme.id).throwOnError();
      }],
      ["a Group", () => db().from("groups").insert({ workspace_id: kept, name: "Sales" }).throwOnError(), () => db().from("groups").delete().eq("workspace_id", kept).eq("everyone", false).throwOnError()],
      ["a Workflow", () => db().from("workflows").insert({ workspace_id: kept, owner_id: p.id, name: "Monthly", config: {} }).throwOnError(), () => db().from("workflows").delete().eq("workspace_id", kept).throwOnError()],
      ["a Feed", () => db().from("feeds").insert({ workspace_id: kept, person_id: p.id, name: "Shop" }).throwOnError(), () => db().from("feeds").delete().eq("workspace_id", kept).throwOnError()],
      ["a name of its own", () => db().from("workspaces").update({ name: "Mine" }).eq("id", kept).throwOnError(), () => db().from("workspaces").update({ name: "Nordwind Demo" }).eq("id", kept).throwOnError()],
    ];
    for (const [what, add, takeBack] of additions) {
      await add();
      expect(await untouched(), what).toBe(false);
      expect((await db().rpc("remove_untouched_practice_workspace", about).throwOnError()).data, what).toBe(false);
      await takeBack();
      expect(await untouched(), `${what} taken back`).toBe(true);
    }
    await db().from("groups").insert({ workspace_id: kept, name: "Sales" }).throwOnError();
    await db().from("profiles").update({ practice_offered_at: new Date().toISOString() }).eq("id", p.id).throwOnError();
    await offerPracticeWorkspaceAtSignIn(p.actor);
    expect((await practiceOf(p.id))!.id).toBe(kept);
  });

  it("counts towards no allowance of the Organisation it lands in", async () => {
    const p = await person();
    const home = (await db().from("workspaces").select("organisation_id").eq("id", p.w.id).single()).data!.organisation_id as string;
    const counts = async (org: string) => Promise.all(["organisation_workspace_count", "organisation_people_count", "organisation_guest_count"].map(async (fn) => (await db().rpc(fn, { p_org: org })).data));
    const before = await counts(home);
    const id = await makePracticeWorkspace(p.actor);
    expect(await counts(home)).toEqual(before);
    const landed = (await practiceOf(p.id))!.organisation_id as string;
    expect((await db().rpc("people_workspace_org", { p_workspace: id })).data).toBeNull();
    if (landed !== home) expect((await counts(landed))[0]).toBe((await db().from("workspaces").select("id", { count: "exact", head: true }).eq("organisation_id", landed).is("practice_for", null).is("trial_ends_at", null).neq("id", DEMO_WORKSPACE_ID)).count);
    const [limit] = (await db().rpc("workspace_limit_of", { p_workspace: id })).data as { metrics: number | null }[] | [];
    expect(limit?.metrics ?? null).toBeNull();
  });
});
