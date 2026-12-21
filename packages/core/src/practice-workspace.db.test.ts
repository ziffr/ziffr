// Making a Practice Workspace, starting it over and deleting it, against the database (spec 0063; GLOSSARY: Practice
// Workspace): every real person, only their own, one each; it holds a copy of the demo with made-up people and sends nothing; the demo is only
// read; Start over deletes that one Workspace with its key and its people and can delete no other.
import { runAccountDeletion } from "./account-deletion";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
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
import { workspace } from "./test/db-fixtures";
import { openRows } from "./sealed-columns";
import { workspaceToday } from "./workspace-clock";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeAll(async () => {
  process.env.ZIFFR_SECRETS_KEY ??= randomBytes(32).toString("base64");
  // The demo as supabase/seed.sql leaves it, whatever an earlier file in the shard did to it (the order changes with the shards): the copy is checked against it.
  for (const fn of ["demo_reset", "prototype_seed_history", "prototype_seed_pins", "prototype_seed_close", "prototype_seed_fill_in", "prototype_seed_calculation_notes", "prototype_seed_metric_words", "prototype_seed_goals", "prototype_seed_dashboard_intros", "prototype_seed_metric_threads", "prototype_seed_showcase"]) {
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
    expect(row).toEqual({ name: "Practice Workspace", practice_for: me, importing_at: null });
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
    // No Webhook is copied, and none comes back with a fresh one, nor a switch.
    expect(await count("webhooks", made)).toBe(0);
    await db().from("webhooks").insert({ id: randomUUID(), workspace_id: made, name: "Mine", url: "https://example.org/hook", secret: "whsec_x", events: [], created_by: me }).throwOnError();
    await db().from("practice_ways").insert({ workspace_id: made, way: "telegram" }).throwOnError();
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

describe("what a Practice Workspace copies of the demo's Metrics, values, dashboards and decks", () => {
  it("is only what the seed made, still as it made it", async () => {
    const demo = DEMO_WORKSPACE_ID;
    const { data: metrics } = await db().from("metrics").select("*").eq("workspace_id", demo).is("formula", null).is("total_targets", null).is("archived_at", null).order("id").throwOnError();
    // A Metric with values, to be edited, and another to take one more value.
    const [edited, kept] = metrics!.filter((m) => m.name === "Revenue").concat(metrics!.filter((m) => m.name !== "Revenue"));
    const { data: widget } = await db().from("widgets").select("template, settings, owner_id").eq("workspace_id", demo).not("dashboard_id", "is", null).limit(1).single().throwOnError();
    const { data: deck } = await db().from("decks").select("name, document, made, owner_id").eq("workspace_id", demo).limit(1).single().throwOnError();
    // Written after the seed recorded its rows, as a visit's are.
    await seedingDemo(async () => {
      const like = Object.fromEntries(Object.entries(edited!).filter(([column]) => column !== "id"));
      const { data: own } = await db().from("metrics").insert({ ...like, slug: "visitor-metric", name: "Visitor metric" }).select("id").single().throwOnError();
      cleanups.push(() => seedingDemo(async () => void (await db().from("metrics").delete().eq("id", own!.id))));
      await db().from("observations").insert({ workspace_id: demo, metric_id: kept!.id, period_start: "2001-01-01", value: 424242, submitter_id: widget!.owner_id, source: "web_form" }).throwOnError();
      cleanups.push(() => seedingDemo(async () => void (await db().from("observations").delete().eq("metric_id", kept!.id).eq("period_start", "2001-01-01"))));
      const { data: board } = await db().from("dashboards").insert({ workspace_id: demo, name: "Visitor dashboard", owner_id: widget!.owner_id }).select("id").single().throwOnError();
      cleanups.push(() => seedingDemo(async () => void (await db().from("dashboards").delete().eq("id", board!.id))));
      await db().from("widgets").insert({ ...widget!, workspace_id: demo, dashboard_id: board!.id, metric_ids: [own!.id], title: "Visitor tile", saved: false, x: 0, y: 0, w: 4, h: 2 }).throwOnError();
      const { data: slides } = await db().from("decks").insert({ ...deck!, workspace_id: demo, name: "Visitor deck" }).select("id").single().throwOnError();
      cleanups.push(() => seedingDemo(async () => void (await db().from("decks").delete().eq("id", slides!.id))));
      await db().from("metrics").update({ description: "Visitor words" }).eq("id", edited!.id).throwOnError();
      cleanups.push(() => seedingDemo(async () => void (await db().from("metrics").update({ description: edited!.description }).eq("id", edited!.id))));
    });

    const { actor } = await person();
    const made = await makePracticeWorkspace(actor);
    const names = async (table: "metrics" | "dashboards" | "decks") => {
      const rows = (await db().from(table).select("id, name").eq("workspace_id", made).throwOnError()).data as unknown as Record<string, unknown>[];
      // A deck's name is not sealed; the others' are.
      return (table === "decks" ? rows : await openRows(table, made, rows)).map((r) => String(r.name));
    };
    const copied = await names("metrics");
    expect(copied).toContain(kept!.name);
    expect(copied).not.toContain("Visitor metric");
    expect(copied).not.toContain(edited!.name);
    expect(copied.length).toBeGreaterThan(5);
    const boards = await names("dashboards");
    expect(boards.length).toBeGreaterThan(2);
    expect(boards).not.toContain("Visitor dashboard");
    const decks = await names("decks");
    expect(decks.length).toBeGreaterThan(0);
    expect(decks).not.toContain("Visitor deck");
    const values = await openRows("observations", made, (await db().from("observations").select("id, metric_id, period_start, value, value_sealed").eq("workspace_id", made).eq("period_start", "2001-01-01").throwOnError()).data as unknown as Record<string, unknown>[]);
    expect(values.map((v) => v.value)).not.toContain(424242);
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
