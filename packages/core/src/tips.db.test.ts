// Tips against the database (GLOSSARY: Tip; spec 0091): the right next Tip for each kind of person, none for those who
// get none, the person's own switch, the Installation Admin's switch, when Home asks, the rhythm, and that erasing a person
// removes what was kept.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { createDashboard } from "./dashboards";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import { MADE_DECKS_ON } from "./made-decks-on";
import { makeSpreadsheetLink, setSpreadsheetLinks } from "./spreadsheet-links";
import { DEMO_WORKSPACE_ID } from "./team";
import { mailboxKey, mailboxMark } from "./mail";
import { workspace } from "./test/db-fixtures";
import { nextTip, setTipChoice, startDefaultTips, tipChoice, tipsOn, tipsQuestionDue, trialTipsNotice } from "./tips";
import { STARTER_THEME } from "./standard-themes";
import { FIRST_ROUND, tipDueAt, TIPS } from "./tips-list";

const made: (() => Promise<unknown>)[] = [];
const savedSwitch = process.env.ZIFFR_TIPS;
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 61).toString("base64"); process.env.ZIFFR_TIPS = "true"; });
afterAll(async () => {
  if (savedSwitch === undefined) delete process.env.ZIFFR_TIPS; else process.env.ZIFFR_TIPS = savedSwitch;
  for (const undo of made.reverse()) await undo();
});

const DAY = 86_400_000;
const T0 = new Date();
/** `days` after the yes every test gives at T0. */
const after = (days: number) => new Date(T0.getTime() + days * DAY);
const HOSTED = { ZIFFR_SITE_URL: "https://ziffr.example.test" };

/** Gives a person a sign-in of their own and returns its id. */
async function account(personId: string): Promise<string> {
  const email = `tip-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await db().auth.admin.createUser({ email, password: randomUUID(), email_confirm: true });
  if (error) throw error;
  made.push(() => db().auth.admin.deleteUser(data.user!.id));
  await db().from("profiles").update({ auth_user_id: data.user!.id, email }).eq("id", personId).throwOnError();
  return data.user!.id;
}

async function space(options: { practice?: boolean } = {}) {
  const w = await workspace("Tips", options);
  made.push(w.cleanup);
  return w;
}

/** A yes given at T0, as stored. */
const yes = (personId: string) => db().from("tip_choices").upsert({ person_id: personId, wants: true, chosen_at: T0.toISOString(), chosen_where: "home" }).throwOnError();
const next = async (personId: string, days = 30, env: Record<string, string> = HOSTED) => (await nextTip(personId, { now: after(days), env }))?.id ?? null;
const sent = (personId: string, tip: string, days: number) => db().from("tips_sent").insert({ person_id: personId, tip, sent_at: after(days).toISOString() }).throwOnError();
/** The first Tip of someone who has done nothing and manages no Workspace. */
const FIRST_FOR_A_MEMBER = "assistant";
/** The Tip left when nothing before it applies, once the assistant Tip has gone. */
const FALLBACK = MADE_DECKS_ON ? "deck" : null;
/** The Tips added after the first design: a test about the older ones takes them out of the way. */
const NEWER = ["one-message", "view-link", "who-sees-what", "approval", "feeds", "compare", "theme"];
/** A quiet time of the person's own, which is one way of choosing how they are asked. */
const quiet = (w: Awaited<ReturnType<typeof space>>, personId: string) => db().from("quiet_hours").insert({ workspace_id: w.id, person_id: personId, from_hour: 22, to_hour: 7 }).throwOnError();
const addPack = (workspaceId: string) => db().from("pack_installs").insert({ workspace_id: workspaceId, pack_id: "example.tips", version: "1.0.0", license: "MIT", source: "upload", manifest: {} }).throwOnError();

describe("the next Tip", () => {
  it("names the Spreadsheet Link only where the person sees a Metric and may make one, until they have one", async () => {
    const w = await space();
    const boss = await w.person("owner");
    const me = await w.person("member");
    await account(me);
    await yes(me);
    for (const t of TIPS) if (t.id !== "spreadsheet-link") await sent(me, t.id, 1);
    const hidden = await w.metric(boss);
    expect(await next(me, 30)).toBeNull();
    await w.token(hidden.id, me);
    expect(await next(me, 30)).toBe("spreadsheet-link");

    await setSpreadsheetLinks(w.actor(boss), false);
    expect(await next(me)).toBeNull();
    // Links on somewhere else do not count while they see no Metric there.
    const other = await space();
    await db().from("memberships").insert({ workspace_id: other.id, user_id: me, role: "member" }).throwOnError();
    await other.metric(await other.person("owner"));
    expect(await next(me)).toBeNull();

    await setSpreadsheetLinks(w.actor(boss), true);
    expect(await next(me)).toBe("spreadsheet-link");
    await makeSpreadsheetLink(w.actor(me, "member"), "Board sheet", [hidden.id]);
    expect(await next(me)).toBeNull();
  });

  it("walks through what a Metric Owner can use and has not used yet", async () => {
    const w = await space();
    const me = await w.person("owner");
    const ben = await w.person("member");
    await account(me);
    await yes(me);
    for (const id of NEWER) await sent(me, id, 1);
    // A deck of their own, so it is not the one left over; no assistants are served until the end.
    await db().from("decks").insert({ workspace_id: w.id, owner_id: me, name: "Board" }).throwOnError();
    expect(await next(me, 30, {})).toBe("pack");
    await addPack(w.id);
    // Nothing tells whether a report was brought in: it goes once.
    expect(await next(me, 30, {})).toBe("report");
    await sent(me, "report", 1);
    expect(await next(me, 30, {})).toBe("your-way");
    await db().from("delivery_preferences").insert({ workspace_id: w.id, user_id: me, kind: "question", connector: "email" }).throwOnError();
    // Ben is here already, so no word about bringing colleagues in.
    expect(await next(me, 30, {})).toBeNull();

    const { data: flow } = await db().from("workflows").insert({ owner_id: me, name: "Monthly", config: { dueWorkingDays: 0, steps: [] }, workspace_id: w.id }).select("id").single().throwOnError();
    const m = await w.metric(me, { workflow_id: flow!.id });
    await w.token(m.id, ben);
    await w.token(m.id, me);

    // Asked by a way that takes replies, then answered that way.
    await db().from("deliveries").insert({ workspace_id: w.id, connector: "email", recipient_id: me, kind: "prompt", subject: "s", body: "b", mail_state: "outbox", answer_source: "mail" }).throwOnError();
    expect(await next(me, 30, {})).toBe("reply");
    await db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: "2026-01-01", value: 1, submitter_id: me, source: "mail" }).throwOnError();
    expect(await next(me, 30, {})).toBe("spreadsheet");

    await db().from("intake_log").insert({ workspace_id: w.id, metric_id: m.id, sender_id: me, sender: "Me", source: "web_form", raw: "1", marks: ["paste"], outcome: "recorded", detail: "", observation_id: await w.value(m.id, "2026-02-01", 2, me) }).throwOnError();
    expect(await next(me, 30, {})).toBe("stand-in");

    await db().from("tokens").update({ stand_in_id: me }).eq("metric_id", m.id).eq("submitter_id", ben).throwOnError();
    expect(await next(me, 30, {})).toBe("alert");

    await db().from("alerts").insert({ workspace_id: w.id, person_id: me, metric_id: m.id, kind: "missing_after_due" }).throwOnError();
    expect(await next(me, 30, {})).toBe("history");

    await w.action({ metric_id: m.id, period_start: "2026-01-01", asker_id: me, assignee_id: ben });
    expect(await next(me, 30, {})).toBe("spreadsheet-link");

    const dashboard = await createDashboard(w.actor(me), "Overview");
    expect(await next(me, 30, {})).toBe("snapshot");
    await db().from("dashboard_snapshots").insert({ workspace_id: w.id, dashboard_id: dashboard, taken_by: me, automatic: false, period_kind: "month", period_start: "2026-01-01", period_end: "2026-01-31", label: "January 2026", frozen: {} }).throwOnError();
    expect(await next(me, 30, {})).toBe("spreadsheet-link");
    expect(await next(me)).toBe("assistant");
    // An Installation that serves no assistants never names them.
    expect(await next(me, 30, {})).toBe("spreadsheet-link");

    // Connected: now what to ask it, once, and only while it is connected and served here.
    const client = `zc_${randomUUID().replaceAll("-", "").slice(0, 22)}`;
    await db().from("oauth_clients").insert({ id: client, name: "Assistant", redirect_uris: ["https://example.test/back"] }).throwOnError();
    made.push(async () => {
      await db().from("assistant_connections").delete().eq("oauth_client_id", client);
      await db().from("oauth_clients").delete().eq("id", client);
    });
    await db().from("assistant_connections").insert({ person_id: me, oauth_client_id: client, expires_on: "2099-01-01" }).throwOnError();
    expect(await next(me)).toBe("assistant-ideas");
    expect(await next(me, 30, {})).toBe("spreadsheet-link");
    await db().from("assistant_connections").update({ revoked_at: new Date().toISOString() }).eq("person_id", me).throwOnError();
    expect(await next(me)).toBe("spreadsheet-link");
    await makeSpreadsheetLink(w.actor(me), "Board sheet", [m.id]);
    expect(await next(me)).toBeNull();
  });

  it("names a Metric's things only to who can see it, and a Snapshot only to who can keep one", async () => {
    const w = await space();
    const boss = await w.person("owner");
    const me = await w.person("member");
    await account(me);
    await yes(me);
    const hidden = await w.metric(boss);
    await createDashboard(w.actor(boss), "Theirs");
    await quiet(w, me);
    for (const id of [...NEWER, "assistant"]) await sent(me, id, 1);
    // A Member hears of no Pack and no invitations, and of no Metric they do not see.
    expect(await next(me)).toBe(FALLBACK);
    await w.share(hidden.id, me);
    expect(await next(me)).toBe("alert");
    await sent(me, "alert", 1);
    expect(await next(me)).toBe("history");
    // A word in a Thread is using it.
    const question = await w.action({ metric_id: hidden.id, period_start: "2026-01-01", asker_id: boss, assignee_id: me });
    expect(await next(me)).toBe("history");
    await db().from("thread_messages").insert({ workspace_id: w.id, action_id: question, author_id: me, body: "Because of the fair." }).throwOnError();
    expect(await next(me)).toBe(FALLBACK);
  });

  it("speaks of Packs only to who manages the Workspace the Pack is in", async () => {
    const mine = await space();
    const theirs = await space();
    const me = await mine.person("owner");
    await account(me);
    await yes(me);
    await theirs.person("owner");
    await db().from("memberships").insert({ workspace_id: theirs.id, user_id: me, role: "member" }).throwOnError();
    await addPack(theirs.id);
    expect(await next(me)).toBe("pack");
    await addPack(mine.id);
    expect(await next(me)).toBe("assistant");
  });

  it("asks an Owner to bring colleagues in only while they could, and until they have", async () => {
    const w = await space();
    const me = await w.person("owner");
    await account(me);
    await yes(me);
    for (const tip of ["pack", "report", "assistant", ...NEWER]) await sent(me, tip, 1);
    await quiet(w, me);
    expect(await next(me)).toBe("colleagues");

    // A trial takes no invitations before an Owner or Admin has sent a value of their own.
    await w.trial("2099-01-01");
    expect(await next(me)).toBe(FALLBACK);
    await db().from("workspaces").update({ trial_ends_at: null }).eq("id", w.id).throwOnError();
    expect(await next(me)).toBe("colleagues");

    await db().from("invitations").insert({ workspace_id: w.id, token: randomUUID(), role: "member", created_by: me, expires_at: after(14).toISOString() }).throwOnError();
    expect(await next(me)).toBe(FALLBACK);
  });

  it("is never one the person already had, and waits for its day", async () => {
    const w = await space();
    const me = await w.person("owner");
    await account(me);
    await yes(me);
    expect(await next(me, 0.5)).toBeNull();
    expect(await next(me, 1)).toBe("pack");
    await sent(me, "pack", 1);
    expect(await next(me, 3)).toBeNull();
    expect(await next(me, 4)).toBe("assistant");
  });
});

describe("the Tips added after the first design", () => {
  /** A person with a yes who has had every Tip but `id`, so the answer is that Tip or nothing. */
  async function only(w: Awaited<ReturnType<typeof space>>, role: "owner" | "admin" | "member", id: string) {
    const me = await w.person(role);
    await account(me);
    await yes(me);
    for (const t of TIPS) if (t.id !== id) await sent(me, t.id, 1);
    return me;
  }

  it("one-message: for who is asked for several Metrics the same way, until a Combined Prompt of their own", async () => {
    const w = await space();
    const boss = await w.person("owner");
    const me = await only(w, "member", "one-message");
    const a = await w.metric(boss);
    const b = await w.metric(boss);
    await db().from("prompts").insert({ workspace_id: w.id, metric_id: a.id, submitter_id: me, source: "mail", text: "t", period_start: "2026-01-01" }).throwOnError();
    expect(await next(me)).toBeNull();
    await db().from("prompts").insert({ workspace_id: w.id, metric_id: b.id, submitter_id: me, source: "mail", text: "t", period_start: "2026-01-01" }).throwOnError();
    expect(await next(me)).toBe("one-message");
    await db().from("deliveries").insert({ workspace_id: w.id, connector: "email", recipient_id: me, kind: "prompt", subject: "s", body: "b", mail_state: "outbox", combined: true }).throwOnError();
    expect(await next(me)).toBeNull();
  });

  it("view-link: for a dashboard's owner, until they made a View Link", async () => {
    const w = await space();
    const boss = await w.person("owner");
    const me = await only(w, "member", "view-link");
    await createDashboard(w.actor(boss), "Theirs");
    expect(await next(me)).toBeNull();
    const dashboard = await createDashboard(w.actor(me, "member"), "Mine");
    expect(await next(me)).toBe("view-link");
    await db().from("view_links").insert({ workspace_id: w.id, object_type: "dashboard", object_id: dashboard, created_by: me, label: "Board", expires_at: after(60).toISOString(), token_hash: randomUUID() }).throwOnError();
    expect(await next(me)).toBeNull();
  });

  it("who-sees-what: for an Owner or Admin with company, until they shared or made a Group", async () => {
    const w = await space();
    const member = await only(w, "member", "who-sees-what");
    expect(await next(member)).toBeNull();
    const me = await only(w, "owner", "who-sees-what");
    expect(await next(me)).toBe("who-sees-what");
    await db().from("audit_events").insert({ workspace_id: w.id, actor_id: me, actor_name: "Me", kind: "group.created" }).throwOnError();
    expect(await next(me)).toBeNull();
  });

  it("approval: for who manages a Workspace, until a Workflow there has an Approve step", async () => {
    const w = await space();
    const member = await only(w, "member", "approval");
    expect(await next(member)).toBeNull();
    const me = await only(w, "owner", "approval");
    expect(await next(me)).toBe("approval");
    await db().from("workflows").insert({ owner_id: me, name: "Plain", config: { dueWorkingDays: 0, steps: [] }, workspace_id: w.id }).throwOnError();
    expect(await next(me)).toBe("approval");
    await db().from("workflows").insert({ owner_id: me, name: "Checked", config: { dueWorkingDays: 0, steps: [{ type: "approve", approvers: [me] }] }, workspace_id: w.id }).throwOnError();
    expect(await next(me)).toBeNull();
  });

  it("feeds: for who manages a Workspace, until they made a Feed", async () => {
    const w = await space();
    const member = await only(w, "member", "feeds");
    expect(await next(member)).toBeNull();
    const me = await only(w, "owner", "feeds");
    expect(await next(me)).toBe("feeds");
    await db().from("feeds").insert({ workspace_id: w.id, person_id: me, created_by: me, name: "CRM" }).throwOnError();
    expect(await next(me)).toBeNull();
  });

  it("compare: for who has a Metric with two periods, until a widget of theirs compares", async () => {
    const w = await space();
    const me = await only(w, "owner", "compare");
    const m = await w.metric(me);
    await w.value(m.id, "2026-01-01", 1, me);
    expect(await next(me)).toBeNull();
    await w.value(m.id, "2026-02-01", 2, me);
    expect(await next(me)).toBe("compare");
    await db().from("widgets").insert({ workspace_id: w.id, owner_id: me, template: "number", metric_ids: [m.id], settings: { compare: ["previous"] } }).throwOnError();
    expect(await next(me)).toBeNull();
  });

  it("theme: for an Owner, until the Workspace has a Theme that is not the standard one", async () => {
    const w = await space();
    const admin = await only(w, "admin", "theme");
    expect(await next(admin)).toBeNull();
    const me = await only(w, "owner", "theme");
    expect(await next(me)).toBe("theme");
    await db().from("themes").insert({ ...STARTER_THEME, workspace_id: w.id, owner_id: me, is_default: true }).throwOnError();
    expect(await next(me)).toBe("theme");
    await db().from("themes").insert({ ...STARTER_THEME, name: "Ours", workspace_id: w.id, owner_id: me }).throwOnError();
    expect(await next(me)).toBeNull();
  });
});

describe("who gets none", () => {
  /** A person who would get a Tip, each case then taking one thing away. */
  async function ready() {
    const w = await space();
    const me = await w.person("member");
    const authId = await account(me);
    await yes(me);
    expect(await next(me)).toBe(FIRST_FOR_A_MEMBER);
    return { w, me, authId };
  }

  it("without a yes, or after a no", async () => {
    const { w, me } = await ready();
    await setTipChoice(w.actor(me, "member"), false, "settings");
    expect(await next(me)).toBeNull();
    await db().from("tip_choices").delete().eq("person_id", me).throwOnError();
    expect(await next(me)).toBeNull();
  });

  it("a Guest, a Contact, or someone without a sign-in", async () => {
    const { w, me } = await ready();
    await w.setRole(me, "guest");
    expect(await next(me)).toBeNull();

    const contact = await w.contact({ email: "c@example.test" });
    await yes(contact);
    expect(await next(contact)).toBeNull();

    const unsigned = await w.person("member");
    await yes(unsigned);
    expect(await next(unsigned)).toBeNull();
  });

  it("a blocked person", async () => {
    const { me, authId } = await ready();
    await db().auth.admin.updateUserById(authId, { ban_duration: "1h" });
    expect(await next(me)).toBeNull();
  });

  it("an account waiting to be deleted", async () => {
    const { me } = await ready();
    const at = new Date().toISOString();
    await db().from("account_deletions").insert({ person_id: me, code_hash: "1".repeat(64), code_expires_at: at, confirmed_at: at, path: "later", run_at: after(14).toISOString() }).throwOnError();
    expect(await next(me)).toBeNull();
  });

  it("someone whose only Workspace is closed, an ended trial or a Practice Workspace", async () => {
    const { w, me } = await ready();
    await w.trial("2026-01-01");
    expect(await next(me)).toBeNull();

    const practice = await space({ practice: true });
    const learner = await practice.person("owner", { id: practice.practiceFor! });
    await account(learner);
    await yes(learner);
    expect(await next(learner)).toBeNull();
  });

  it("anyone in the demo", async () => {
    const demo = { personId: "sara", workspaceId: DEMO_WORKSPACE_ID, role: "owner" as const };
    expect(await tipChoice(demo)).toEqual({ offered: false, wants: null });
    await expect(setTipChoice(demo, true, "home")).rejects.toThrow(Forbidden);

    const { data } = await db().from("memberships").select("user_id").eq("workspace_id", DEMO_WORKSPACE_ID).eq("role", "owner").limit(1).throwOnError();
    const person = data?.[0]?.user_id as string | undefined;
    if (!person) return;
    await yes(person);
    made.push(async () => db().from("tip_choices").delete().eq("person_id", person));
    expect(await next(person)).toBeNull();
  });
});

describe("a person's switch", () => {
  it("is their own, keeps the first date of the same answer, and a yes is only for those Tips are for", async () => {
    const w = await space();
    const me = await w.person("member");
    const guest = await w.person("guest");
    const actor = w.actor(me, "member");
    expect(await tipChoice(actor)).toEqual({ offered: true, wants: null });
    await setTipChoice(actor, true, "home", T0);
    await setTipChoice(actor, true, "settings", after(5));
    const { data } = await db().from("tip_choices").select("wants, chosen_where, chosen_at").eq("person_id", me).single().throwOnError();
    expect([data!.wants, data!.chosen_where, new Date(data!.chosen_at as string).getTime()]).toEqual([true, "home", T0.getTime()]);
    expect(await tipChoice(actor)).toEqual({ offered: true, wants: true });

    await expect(setTipChoice(w.actor(guest, "guest"), true, "home")).rejects.toThrow(Forbidden);
    await setTipChoice(w.actor(guest, "guest"), false, "settings");
    await expect(setTipChoice(actor, "yes" as unknown as boolean, "home")).rejects.toThrow(Forbidden);
    await expect(setTipChoice(actor, true, "stop_link" as unknown as "home")).rejects.toThrow(Forbidden);
    await expect(setTipChoice({ ...actor, key: { id: 1 } } as never, false, "settings")).rejects.toThrow(Forbidden);
  });

  it("goes with the person, and no Tip is recorded twice", async () => {
    const w = await space();
    await w.person("owner");
    const me = await w.person("member");
    await yes(me);
    await sent(me, "deck", 1);
    const again = await db().from("tips_sent").insert({ person_id: me, tip: "deck" });
    expect(again.error?.code).toBe("23505");

    await w.dropMember(me);
    await erasePerson({ personId: me });
    for (const table of ["tip_choices", "tips_sent"]) {
      const { data } = await db().from(table).select("person_id").eq("person_id", me).throwOnError();
      expect(data).toEqual([]);
    }
  });
});

describe("the Installation Admin's switch", () => {
  it("is off unless it says true", async () => {
    expect(await tipsOn({})).toBe(false);
    expect(await tipsOn({ ZIFFR_TIPS: "1" })).toBe(false);
    expect(await tipsOn({ ZIFFR_TIPS: "false" })).toBe(false);
    expect(await tipsOn({ ZIFFR_TIPS: "true" })).toBe(true);
  });

  it("off: nothing is asked or offered and no new yes is taken, but a no is", async () => {
    const w = await space();
    const me = await w.person("member");
    const actor = w.actor(me, "member");
    const m = await w.metric(me);
    await w.value(m.id, "2026-02-01", 2, me);
    process.env.ZIFFR_TIPS = "false";
    try {
      expect(await tipsQuestionDue(actor)).toBe(false);
      expect(await tipChoice(actor)).toEqual({ offered: false, wants: null });
      await expect(setTipChoice(actor, true, "home")).rejects.toThrow(Forbidden);
      await setTipChoice(actor, false, "settings");
      expect((await tipChoice(actor)).wants).toBe(false);
      await expect(setTipChoice(actor, true, "settings")).rejects.toThrow(Forbidden);
    } finally { process.env.ZIFFR_TIPS = "true"; }
  });
});

describe("the question on Home", () => {
  it("comes after the person's own first value, and either answer puts it away", async () => {
    const w = await space();
    const owner = await w.person("owner");
    const me = await w.person("member");
    const actor = w.actor(me, "member");
    const m = await w.metric(owner);
    await w.value(m.id, "2026-01-01", 1, owner);
    expect(await tipsQuestionDue(actor)).toBe(false);
    await w.value(m.id, "2026-02-01", 2, me);
    expect(await tipsQuestionDue(actor)).toBe(true);
    expect(await tipsQuestionDue({ ...actor, key: { id: 1 } } as never)).toBe(false);
    await setTipChoice(actor, false, "home");
    expect(await tipsQuestionDue(actor)).toBe(false);

    expect(await tipsQuestionDue(w.actor(owner))).toBe(true);
    await setTipChoice(w.actor(owner), true, "home");
    expect(await tipsQuestionDue(w.actor(owner))).toBe(false);
  });

  it("is never for a Guest, in a Practice Workspace or in the demo", async () => {
    const w = await space();
    const owner = await w.person("owner");
    const guest = await w.person("guest");
    const m = await w.metric(owner);
    await w.value(m.id, "2026-01-01", 1, guest);
    expect(await tipsQuestionDue(w.actor(guest, "guest"))).toBe(false);

    const practice = await space({ practice: true });
    const alone = await practice.person("owner", { id: practice.practiceFor! });
    const own = await practice.metric(alone);
    await practice.value(own.id, "2026-01-01", 1, alone);
    expect(await tipsQuestionDue(practice.actor(alone))).toBe(false);

    await w.value(m.id, "2026-02-01", 2, owner);
    expect(await tipsQuestionDue({ personId: owner, workspaceId: DEMO_WORKSPACE_ID, role: "owner" })).toBe(false);
  });
});

describe("on by default in trials", () => {
  const NAME = "ZIFFR_TIPS_DEFAULT_FOR_TRIALS";
  const was = process.env[NAME];
  afterAll(() => { if (was === undefined) delete process.env[NAME]; else process.env[NAME] = was; });
  // The Installation has had the default on since before anyone below joins; written once, so only where it is not yet.
  beforeAll(async () => { await db().from("tip_default_since").upsert({ one: true }, { onConflict: "one", ignoreDuplicates: true }).throwOnError(); });
  const since = async () => (await db().from("tip_default_since").select("since").single().throwOnError()).data!.since as string;
  const recorded = async (id: string) => (await db().from("tip_choices").select("chosen_where").eq("person_id", id).maybeSingle().throwOnError()).data?.chosen_where ?? null;
  /** A Workspace of a paying Organisation with this person in it. */
  const bought = async (me: string) => {
    const org = (await db().from("organisations").insert({ name: "Paying", paid_plan: true }).select("id").single().throwOnError()).data!.id as string;
    const id = (await db().from("workspaces").insert({ name: "Bought", organisation_id: org }).select("id").single().throwOnError()).data!.id as string;
    made.push(async () => {
      await db().from("workspaces").delete().eq("id", id).throwOnError();
      await db().from("organisations").delete().eq("id", org).throwOnError();
    });
    await db().from("memberships").insert({ workspace_id: id, user_id: me, role: "member" }).throwOnError();
  };
  const trial = async (ends = DAY) => {
    const w = await space();
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + ends).toISOString() }).eq("id", w.id).throwOnError();
    return w;
  };
  const person = async (w: Awaited<ReturnType<typeof space>>, role: "owner" | "member" | "guest" = "member") => {
    const id = await w.person(role);
    await account(id);
    return id;
  };

  it("is on for the people of a running trial only, and only where the setting says so", async () => {
    const w = await trial();
    const me = await person(w);
    delete process.env[NAME];
    expect(await tipChoice(w.actor(me))).toEqual({ offered: true, wants: null });
    expect(await trialTipsNotice(me)).toBe(false);
    process.env[NAME] = "true";
    expect(await tipChoice(w.actor(me))).toEqual({ offered: true, wants: true });
    expect(await tipsQuestionDue(w.actor(me))).toBe(false);
    expect(await trialTipsNotice(me)).toBe(true);

    const guest = await person(w, "guest");
    expect((await tipChoice(w.actor(guest))).wants).toBeNull();
    const kept = await space();
    const ordinary = await person(kept);
    expect((await tipChoice(kept.actor(ordinary))).wants).toBeNull();
    const over = await trial(-3_600_000);
    const late = await person(over);
    expect((await tipChoice(over.actor(late))).wants).toBeNull();
  });

  it("never overrides a no, nor someone who stopped Ziffr's emails", async () => {
    process.env[NAME] = "true";
    const w = await trial();
    const no = await person(w);
    await setTipChoice(w.actor(no), false, "settings");
    expect((await tipChoice(w.actor(no))).wants).toBe(false);
    expect(await trialTipsNotice(no)).toBe(false);

    const requests = await person(w);
    await db().from("email_opt_outs").insert({ workspace_id: w.id, person_id: requests }).throwOnError();
    const digest = await person(w);
    await db().from("usage_digest_opt_outs").insert({ person_id: digest }).throwOnError();
    const invitations = await person(w);
    const local = `stop.${randomUUID().slice(0, 8)}`;
    await db().from("profiles").update({ email: `${local}+tag@googlemail.com` }).eq("id", invitations).throwOnError();
    const address_key = mailboxKey(`${local}@gmail.com`);
    await db().from("invitation_stops").insert({ address_key }).throwOnError();
    made.push(async () => { await db().from("invitation_stops").delete().eq("address_key", address_key); });

    await startDefaultTips(T0, [no, requests, digest, invitations]);
    const rows = (await db().from("tip_choices").select("person_id, wants").in("person_id", [no, requests, digest, invitations]).throwOnError()).data;
    expect(rows).toEqual([{ person_id: no, wants: false }]);
    for (const id of [requests, digest, invitations]) expect((await tipChoice(w.actor(id))).wants).toBeNull();
  });

  const defaulted = async () => {
    process.env[NAME] = "true";
    const w = await trial();
    const me = await person(w);
    await startDefaultTips(T0, [me]);
    expect(await nextTip(me, { now: after(2) })).toBeTruthy();
    return { w, me };
  };
  const stoppedNow = async (w: Awaited<ReturnType<typeof space>>, me: string) => {
    expect(await nextTip(me, { now: after(2) })).toBeNull();
    expect((await tipChoice(w.actor(me))).wants).not.toBe(true);
  };

  it("stops a recorded default once the setting is off", async () => {
    const { w, me } = await defaulted();
    delete process.env[NAME];
    await stoppedNow(w, me);
  });

  it("stops a recorded default for a later stop of requests or the Usage Digest", async () => {
    const a = await defaulted();
    await db().from("email_opt_outs").insert({ workspace_id: a.w.id, person_id: a.me }).throwOnError();
    await stoppedNow(a.w, a.me);
    const b = await defaulted();
    await db().from("usage_digest_opt_outs").insert({ person_id: b.me }).throwOnError();
    await stoppedNow(b.w, b.me);
  });

  it("stops a recorded default for a later stop of invitations, also at an international domain", async () => {
    const { w, me } = await defaulted();
    const email = `stop.${randomUUID().slice(0, 8)}+tag@b\u00fccher.example`;
    await db().from("profiles").update({ email }).eq("id", me).throwOnError();
    const address_key = mailboxKey(email);
    expect(address_key).toContain("@xn--");
    await db().from("invitation_stops").insert({ address_key }).throwOnError();
    made.push(async () => { await db().from("invitation_stops").delete().eq("address_key", address_key); });
    await stoppedNow(w, me);
  });

  it("stops when the trial ended without a plan or the person is only a Guest, and goes on with a paid plan", async () => {
    const { w, me } = await defaulted();
    await db().from("memberships").update({ role: "guest" }).eq("workspace_id", w.id).eq("user_id", me).throwOnError();
    await stoppedNow(w, me);
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", w.id).eq("user_id", me).throwOnError();

    // Kept as an ordinary Workspace without a purchase.
    await db().from("workspaces").update({ trial_ends_at: null }).eq("id", w.id).throwOnError();
    await stoppedNow(w, me);

    // Bought: a Workspace of a paying Organisation keeps the recorded default going.
    await bought(me);
    expect(await nextTip(me, { now: after(2) })).toBeTruthy();
    expect((await tipChoice(w.actor(me))).wants).toBe(true);
  });

  it("is never started by a paying Organisation's Workspace, only kept going", async () => {
    process.env[NAME] = "true";
    const w = await space();
    const me = await person(w);
    await bought(me);
    await startDefaultTips(T0, [me]);
    expect(await recorded(me)).toBeNull();
    expect((await tipChoice(w.actor(me))).wants).toBeNull();
  });

  it("starts only for who joined since the setting was first on, and keeps that moment", async () => {
    process.env[NAME] = "true";
    const w = await trial();
    expect(await trialTipsNotice(await person(w))).toBe(true);
    const first = await since();
    const me = await person(w);
    await db().from("memberships").update({ created_at: new Date(Date.parse(first) - 1000).toISOString() }).eq("workspace_id", w.id).eq("user_id", me).throwOnError();
    await startDefaultTips(T0, [me]);
    expect(await recorded(me)).toBeNull();
    expect((await tipChoice(w.actor(me))).wants).toBeNull();
    expect(await since()).toBe(first);
    await db().from("memberships").update({ created_at: first }).eq("workspace_id", w.id).eq("user_id", me).throwOnError();
    await startDefaultTips(T0, [me]);
    expect(await recorded(me)).toBe("trial_default");
  });

  it("stays off for the mailbox of an erased person who said no or stopped, and for no other", async () => {
    process.env[NAME] = "true";
    const first = await trial();
    const local = () => `gone.${randomUUID().slice(0, 8)}`;
    const addresses = [local(), local(), local()].map((l) => `${l}@gmail.com`);
    const [said, stopped, never] = [await person(first), await person(first), await person(first)];
    for (const [i, id] of [said, stopped, never].entries()) await db().from("profiles").update({ email: addresses[i] }).eq("id", id).throwOnError();
    await setTipChoice(first.actor(said), false, "settings");
    await db().from("usage_digest_opt_outs").insert({ person_id: stopped }).throwOnError();
    const marks = addresses.map(mailboxMark);
    made.push(async () => { await db().from("tip_stops").delete().in("address_hash", marks); });
    for (const id of [said, stopped, never]) {
      await first.dropMember(id);
      await erasePerson({ personId: id });
    }
    const kept = (await db().from("tip_stops").select("*").in("address_hash", marks).throwOnError()).data!;
    expect(kept.map((r) => r.address_hash).sort()).toEqual(marks.slice(0, 2).sort());
    expect(Object.keys(kept[0]!)).toEqual(["address_hash"]);

    // The same mailboxes sign up again, spelled differently.
    const w = await trial();
    const back = [await person(w), await person(w), await person(w)];
    for (const [i, id] of back.entries()) await db().from("profiles").update({ email: addresses[i]!.replace("@gmail.com", "+again@googlemail.com") }).eq("id", id).throwOnError();
    await startDefaultTips(T0, back);
    expect(await Promise.all(back.map(recorded))).toEqual([null, null, "trial_default"]);
    // Their own yes is not held back.
    await setTipChoice(w.actor(back[0]!), true, "settings", T0);
    expect(await nextTip(back[0]!, { now: after(2) })).toBeTruthy();
  });

  it("is replaced by the person's own yes, which no later stop of other emails undoes; a no stays", async () => {
    const { w, me } = await defaulted();
    await setTipChoice(w.actor(me), true, "settings", T0);
    const where = async () => (await db().from("tip_choices").select("chosen_where").eq("person_id", me).single().throwOnError()).data!.chosen_where;
    expect(await where()).toBe("settings");
    delete process.env[NAME];
    await db().from("usage_digest_opt_outs").insert({ person_id: me }).throwOnError();
    expect(await nextTip(me, { now: after(2) })).toBeTruthy();
    expect((await tipChoice(w.actor(me))).wants).toBe(true);
    await setTipChoice(w.actor(me), false, "settings", T0);
    expect(await nextTip(me, { now: after(2) })).toBeNull();
  });
});

describe("the rhythm", () => {
  it("is the day after the yes, then 3 days, then 7, then 14", () => {
    const due = (n: number, later = false) => (tipDueAt({ yesAt: T0, lastSentAt: n ? after(100) : null, sent: n, later }).getTime() - (n ? after(100) : T0).getTime()) / DAY;
    expect([0, 1, 4, 5, 8, 13, 14, 15, 16].map((n) => due(n))).toEqual([1, 3, 3, 7, 7, 7, 7, 14, 14]);
    expect(due(2, true)).toBe(14);
    // A new yes after a long no waits a day again.
    expect(tipDueAt({ yesAt: after(50), lastSentAt: after(1), sent: 1 })).toEqual(after(51));
  });

  it("has twenty-two Tips in their order, the first fifteen the first round, each short and opening a screen", () => {
    expect(TIPS.map((t) => t.id)).toEqual(["pack", "reply", "one-message", "assistant", "chat-app", "spreadsheet", "colleagues", "report", "view-link", "who-sees-what", "stand-in", "alert", "history", "snapshot", "deck",
      "your-way", "assistant-ideas", "spreadsheet-link", "approval", "feeds", "compare", "theme"]);
    expect(TIPS.length).toBe(22);
    expect(FIRST_ROUND).toBe(15);
    for (const t of TIPS) {
      expect(t.path.startsWith("/")).toBe(true);
      expect(t.text.split(/[.!?](?:\s|$)/).filter(Boolean).length).toBeLessThanOrEqual(3);
    }
  });
});
