// A person's Tips (GLOSSARY: Tip; spec 0091): whether Ziffr asks them, their yes or no, and which Tip is next for them.
//
// Consent: the person switches Tips on (setTipChoice, their own Actor, never a key or the demo). The one exception: where
// ZIFFR_TIPS_DEFAULT_FOR_TRIALS is set, they are on for the people who joined a running Trial Workspace since the setting
// was first on, never chose and stopped nothing; they are told where they sign up or join. That default is not a yes:
// whether it still holds (defaultHolds) is asked again at every send and wherever it is shown. Nothing here sends:
// tips-send.ts does.
// Who gets one: a person with a sign-in whose Tips are on and is an Owner, Admin or Member of a real Workspace (not the demo,
// not a Practice Workspace, not one that is closed, being imported or a trial that ended); never a Contact, a Guest, a
// blocked person or one whose account waits to be deleted.
// Visibility: every rule reads only the person's own records and what they themselves may see, and only the Tip, which is
// fixed words, leaves here. A read that fails throws, so that nobody is sent a Tip on a guess.
// The Installation Admin's switch (off by default; tipsOn): while it is off nobody is asked, nothing is offered and no new
// yes is taken. nextTip does not look at it: whoever sends must call tipsOn first.
import { isDeepStrictEqual } from "node:util";
import { Forbidden, type Actor, type WorkspaceRoleName } from "./actor";
import { visibleDashboards, visibleMetricIdsStrict } from "./access";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { inviteGate } from "./invite-gate";
import { MADE_DECKS_ON } from "./made-decks-on";
import { mailboxKey, mailboxMark } from "./mail";
import { mayAddPack } from "./packs";
import { pasteMetrics } from "./paste-values";
import { assertRoomToInvite, PeopleAllowanceReached } from "./people-allowance";
import { remoteMcpEnabled } from "./remote-mcp-on";
import { ServerFault } from "./server-fault";
import { settingsInEffect } from "./settings-in-effect";
import { STARTER_THEME } from "./standard-themes";
import { slackSends } from "./slack-send";
import { spreadsheetLinksOn } from "./spreadsheet-links";
import { mayTakeSnapshot } from "./snapshots";
import { DEMO_WORKSPACE_ID } from "./team";
import { teamsSends } from "./teams-send";
import { noteTipsDefault } from "./tips-default-since";
import { telegramSends } from "./telegram-send";
import { FIRST_ROUND, tipDueAt, TIPS, tipsByDefaultForTrials, tipsSwitchedOn, type Tip, type TipId } from "./tips-list";
import { trialEnded } from "./trials";
import { personBlocked } from "./user-block";
import { whatsAppSends } from "./whatsapp-send";
import { getMetrics } from "./workspace-data";
import { openWorkflowRows } from "./workflow-rows";

const FAILED = "Ziffr could not read your tips. Try again in a moment.";

/** Where a person gave their yes or no on screen. The stop link (spec 0091) records its own. */
export type TipChoiceFrom = "home" | "settings";

/** The acting person's choice: whether Tips are for them at all, and their answer (null: never answered). */
export type TipChoice = { offered: boolean; wants: boolean | null };

async function read<R extends { data: unknown; error: unknown }>(query: PromiseLike<R>): Promise<R["data"]> {
  const { data, error } = await query;
  if (error) throw new ServerFault(FAILED);
  return data;
}

/** Whether the query finds at least one row. */
async function has(query: PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<boolean> {
  return ((await read(query)) ?? []).length > 0;
}

/** The Workspaces that count for a person's Tips, each with the Actor they are there. */
async function tipWorkspaces(personId: string): Promise<Actor[]> {
  const rows = await read(db().from("memberships").select("workspace_id, role, workspaces!inner(practice_for, closed_by_admin_at, importing_at)")
    .eq("user_id", personId).in("role", ["owner", "admin", "member"]).neq("workspace_id", DEMO_WORKSPACE_ID)
    .is("workspaces.practice_for", null).is("workspaces.closed_by_admin_at", null).is("workspaces.importing_at", null).order("workspace_id"));
  const found: Actor[] = [];
  for (const r of rows ?? []) {
    if (await trialEnded(r.workspace_id as string)) continue;
    found.push({ personId, workspaceId: r.workspace_id as string, role: r.role as WorkspaceRoleName });
  }
  return found;
}

/** Whether Tips are on for this Installation: the Installation Admin's switch (ZIFFR_TIPS, on the server or under
 * Installation settings), off unless switched on. Ask it before asking anyone, offering the switch or sending a Tip. */
export async function tipsOn(env: Record<string, string | undefined> = process.env): Promise<boolean> {
  return tipsSwitchedOn(await settingsInEffect(env));
}

/** How many people one read of the default asks for; at most what the database answers at once. */
const PAGE = 500;

/** Of these people (null: everyone), those the default for people who try Ziffr holds for now: the setting is on, they are
 * an Owner, Admin or Member there, and stopped none of Ziffr's emails for requests, the Usage Digest or invitations, nor
 * did an erased account of the same mailbox say no. `starting`: to start one, so only those with no choice, in a running
 * trial they joined since the setting was first on; otherwise a paying Organisation's Workspace also keeps it going. */
async function defaultHolds(only: string[] | null, starting = false): Promise<string[]> {
  if (!tipsByDefaultForTrials(await settingsInEffect())) return [];
  const held: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const rows = ((await read(db().rpc("tip_default_due", { p_demo: DEMO_WORKSPACE_ID, p_only: only, p_new: starting }).range(from, from + PAGE - 1))) ?? []) as { person_id: string; email: string }[];
    // Both stops are kept by mailbox, so they are compared as mailboxKey spells one; few at a time, for the URL.
    for (let i = 0; i < rows.length; i += 50) {
      const some = rows.slice(i, i + 50).map((r) => ({ id: r.person_id, key: mailboxKey(r.email), mark: mailboxMark(r.email) }));
      const stops = (await read(db().from("invitation_stops").select("address_key").in("address_key", some.map((p) => p.key)))) ?? [];
      const kept = (await read(db().from("tip_stops").select("address_hash").in("address_hash", some.map((p) => p.mark)))) ?? [];
      const stopped = new Set([...stops.map((s) => s.address_key as string), ...kept.map((s) => s.address_hash as string)]);
      held.push(...some.filter((p) => !stopped.has(p.key) && !stopped.has(p.mark)).map((p) => p.id));
    }
    if (rows.length < PAGE) return held;
  }
}

/** Records the default for those it holds for and who have no choice, so that the rhythm starts. For the scheduled job:
 * it acts for no person. A choice that is there, also one made at the same moment, is never touched. */
export async function startDefaultTips(now: Date, only: string[] | null = null): Promise<void> {
  if (!(await noteTipsDefault())) return;
  const rows = (await defaultHolds(only, true)).map((id) => ({ person_id: id, wants: true, chosen_at: now.toISOString(), chosen_where: "trial_default" }));
  if (!rows.length) return;
  const { error } = await db().from("tip_choices").upsert(rows, { onConflict: "person_id", ignoreDuplicates: true });
  if (error) throw new ServerFault(FAILED);
}

/** Whether to tell this person, who is about to join a trial, that Tips will come by email: the default applies on this
 * Installation and they have not said no. Reads only their own choice. */
export async function trialTipsNotice(personId: string): Promise<boolean> {
  if (!(await noteTipsDefault())) return false;
  const row = await read(db().from("tip_choices").select("wants").eq("person_id", personId).maybeSingle());
  return row?.wants !== false;
}

/** A person's own switch: never a key, and never in the demo, whose visitors all act as the same made-up people. */
function ownSwitch(actor: Actor): string {
  if (!actor?.personId || actor.key) throw new Forbidden("Only you can choose your tips.");
  refuseInDemo(actor);
  return actor.personId;
}

/** The acting person's own choice. One for each person, whichever Workspace they ask from; never offered in the demo or
 * while Tips are off here. `wants` is true only while Tips would really come: their own yes, or a default that holds. */
export async function tipChoice(actor: Actor): Promise<TipChoice> {
  if (!actor?.personId || actor.key || actor.workspaceId === DEMO_WORKSPACE_ID) return { offered: false, wants: null };
  const row = await read(db().from("tip_choices").select("wants, chosen_where").eq("person_id", actor.personId).maybeSingle());
  const offered = (await tipsOn()) && (await tipWorkspaces(actor.personId)).length > 0;
  if (row && row.chosen_where !== "trial_default") return { offered, wants: row.wants as boolean };
  // On by default shows as on, also before the job has recorded it, only while it holds; switching off records their no.
  return { offered, wants: offered && (await defaultHolds([actor.personId], !row)).length ? true : null };
}

/** Records the acting person's yes or no, with when and where. Giving the same answer again keeps the first record, so
 * the rhythm does not start over; their own answer replaces a default. A yes only while Tips are on here and from someone they are for; a no always. */
export async function setTipChoice(actor: Actor, wants: boolean, from: TipChoiceFrom, now = new Date()): Promise<void> {
  const personId = ownSwitch(actor);
  if (typeof wants !== "boolean" || (from !== "home" && from !== "settings")) throw new Forbidden("That is not a choice about tips.");
  if (wants && !(await tipsOn())) throw new Forbidden("Tips are not switched on here.");
  if (wants && !(await tipWorkspaces(personId)).length) throw new Forbidden("Tips are for the Owners, Admins and Members of a Workspace.");
  const before = await read(db().from("tip_choices").select("wants, chosen_where").eq("person_id", personId).maybeSingle());
  if (before?.wants === wants && before.chosen_where !== "trial_default") return;
  const { error } = await db().from("tip_choices").upsert({ person_id: personId, wants, chosen_at: now.toISOString(), chosen_where: from });
  if (error) throw new ServerFault("Ziffr could not save your choice. Try again.");
}

/** Whether Home asks the acting person now whether they want Tips: Tips are on, they never answered, they have sent in a
 * value of their own, and the Workspace they are in is one that counts (never the demo, a Practice Workspace or one where
 * they are a Guest). Reads only the person's own records, and tells nothing but yes or no. */
export async function tipsQuestionDue(actor: Actor): Promise<boolean> {
  if (!actor?.personId || actor.key || actor.workspaceId === DEMO_WORKSPACE_ID || actor.role === "guest") return false;
  const personId = actor.personId;
  if (!(await tipsOn())) return false;
  if (await has(db().from("tip_choices").select("person_id").eq("person_id", personId).limit(1))) return false;
  if (await has(db().from("account_deletions").select("person_id").eq("person_id", personId).not("confirmed_at", "is", null))) return false;
  const ids = (await tipWorkspaces(personId)).map((a) => a.workspaceId);
  if (!ids.includes(actor.workspaceId)) return false;
  // Nobody is asked for what is already on.
  if ((await defaultHolds([personId], true)).length) return false;
  return has(db().from("observations").select("id").in("workspace_id", ids).eq("submitter_id", personId).eq("imported", false).limit(1));
}

type Context = { personId: string; places: Actor[]; ids: string[]; env: Record<string, string | undefined>; now: Date };
/** `knowable: false` marks a Tip whose rule cannot tell whether it was done (it is sent once), so no share is shown for it. */
type Rule = { used: (c: Context) => Promise<boolean>; can: (c: Context) => Promise<boolean>; knowable?: false };

/** The ways whose messages can be answered by replying. */
const REPLY_SOURCES = ["mail", "slack", "teams", "telegram", "whatsapp"];
/** How far back a request still counts as "they are asked": long enough for a quarterly Metric. */
const ASKED_DAYS = 100;

async function anyPlace(places: Actor[], test: (actor: Actor) => Promise<boolean>): Promise<boolean> {
  for (const actor of places) if (await test(actor)) return true;
  return false;
}

/** The person's own Metrics that people send values for: not archived, not derived. */
const ownMetrics = async (c: Context) => (await read(db().from("metrics").select("id, workflow_id").in("workspace_id", c.ids).eq("owner_id", c.personId).is("archived_at", null).is("formula", null))) ?? [];

/** The Workspaces where the person is an Owner or Admin: what a Tip about managing one may look at. */
const managed = (c: Context) => c.places.filter((a) => a.role === "owner" || a.role === "admin");

/** Whether the person sees at least one Metric of this Workspace. */
async function seesAMetricIn({ workspaceId: ws, personId }: Actor): Promise<boolean> {
  const metrics = (await getMetrics(ws)).filter((m) => !m.archived_at);
  return metrics.length > 0 && (await visibleMetricIdsStrict(ws, personId, metrics)).size > 0;
}

/** Whether the person sees at least one Metric somewhere. */
const seesAMetric = (c: Context) => anyPlace(c.places, seesAMetricIn);

/** Whether an invitation could be made there now: the trial's invite gate and the People Allowance both leave room. */
async function mayInvite(actor: Actor): Promise<boolean> {
  if ((await inviteGate(actor)).state !== "open") return false;
  try {
    await assertRoomToInvite(actor.workspaceId, "member", null, actor.personId);
    return true;
  } catch (e) {
    if (e instanceof PeopleAllowanceReached) return false;
    throw e;
  }
}

/** For each Tip, whether the person has used the thing and whether they can. */
const RULES: Record<TipId, Rule> = {
  pack: {
    used: async (c) => {
      const ids = managed(c).map((a) => a.workspaceId);
      return ids.length > 0 && has(db().from("pack_installs").select("id").in("workspace_id", ids).limit(1));
    },
    can: async (c) => c.places.some(mayAddPack),
  },
  // Nothing tells whether a report was brought in, so it is sent once.
  // Owners only: a report usually brings a Theme, and only an Owner may add a Pack that holds one.
  report: { knowable: false, used: async () => false, can: async (c) => c.places.some((a) => a.role === "owner" && mayAddPack(a)) },
  reply: {
    used: (c) => has(db().from("observations").select("id").in("workspace_id", c.ids).eq("submitter_id", c.personId).in("source", REPLY_SOURCES).limit(1)),
    // Each Delivery keeps whether a reply to it is taken (answer_source), as decided when it was made; a Combined Prompt
    // keeps it for each figure it lists.
    can: async (c) => {
      const since = new Date(c.now.getTime() - ASKED_DAYS * 86_400_000).toISOString();
      return (await has(db().from("deliveries").select("id").in("workspace_id", c.ids).eq("recipient_id", c.personId).eq("kind", "prompt").in("answer_source", REPLY_SOURCES).gte("created_at", since).limit(1)))
        || has(db().from("delivery_prompts").select("id, deliveries!inner(recipient_id)").in("workspace_id", c.ids).eq("reply_here", true).in("answer_source", REPLY_SOURCES)
          .eq("deliveries.recipient_id", c.personId).gte("deliveries.created_at", since).limit(1));
    },
  },
  "chat-app": {
    used: async (c) => {
      for (const table of ["slack_links", "teams_links", "telegram_links", "whatsapp_links"]) {
        if (await has(db().from(table).select("person_id").in("workspace_id", c.ids).eq("person_id", c.personId).limit(1))) return true;
      }
      return false;
    },
    can: (c) => anyPlace(c.places, async ({ workspaceId: ws }) => (await slackSends(ws)) || (await teamsSends(ws)) || (await telegramSends(ws)) || (await whatsAppSends(ws))),
  },
  "your-way": {
    used: async (c) => (await has(db().from("delivery_preferences").select("user_id").in("workspace_id", c.ids).eq("user_id", c.personId).limit(1)))
      || (await has(db().from("delivery_preferences").select("user_id").is("workspace_id", null).eq("user_id", c.personId).limit(1)))
      || has(db().from("quiet_hours").select("person_id").in("workspace_id", c.ids).eq("person_id", c.personId).limit(1)),
    can: async () => true,
  },
  colleagues: {
    // Their own invitation, or company in a Workspace they manage, whose members they see anyway.
    used: async (c) => {
      const ids = managed(c).map((a) => a.workspaceId);
      if (!ids.length) return false;
      return (await has(db().from("invitations").select("id").in("workspace_id", ids).eq("created_by", c.personId).limit(1)))
        || has(db().from("memberships").select("user_id").in("workspace_id", ids).neq("user_id", c.personId).limit(1));
    },
    can: (c) => anyPlace(managed(c), mayInvite),
  },
  "stand-in": {
    used: async (c) => {
      const mine = (await ownMetrics(c)).map((m) => m.id as number);
      return mine.length > 0 && has(db().from("tokens").select("metric_id").in("metric_id", mine).not("stand_in_id", "is", null).limit(1));
    },
    // Asked for: a Workflow asks for the Metric and someone is named to send it.
    can: async (c) => {
      const asked = (await ownMetrics(c)).filter((m) => m.workflow_id !== null).map((m) => m.id as number);
      return asked.length > 0 && has(db().from("tokens").select("metric_id").in("metric_id", asked).is("stands_in_for", null).limit(1));
    },
  },
  alert: {
    used: (c) => has(db().from("alerts").select("id").in("workspace_id", c.ids).eq("person_id", c.personId).limit(1)),
    can: seesAMetric,
  },
  history: {
    // A Question of their own (not one a Workflow's step made, which has a purpose) or a message in any Thread.
    used: async (c) => (await has(db().from("actions").select("id").in("workspace_id", c.ids).eq("asker_id", c.personId).eq("kind", "question").is("purpose", null).limit(1)))
      || has(db().from("thread_messages").select("id").in("workspace_id", c.ids).eq("author_id", c.personId).eq("status_line", false).limit(1)),
    can: seesAMetric,
  },
  spreadsheet: {
    // A pasted or dropped value carries the mark "paste" in the intake; one that was refused recorded no value.
    used: (c) => has(db().from("intake_log").select("id").in("workspace_id", c.ids).eq("sender_id", c.personId).contains("marks", ["paste"]).not("observation_id", "is", null).limit(1)),
    can: (c) => anyPlace(c.places, async (actor) => (await pasteMetrics(actor)).length > 0),
  },
  snapshot: {
    // An automatic one was not made by them; one they deleted since was.
    used: (c) => has(db().from("dashboard_snapshots").select("id").in("workspace_id", c.ids).eq("taken_by", c.personId).eq("automatic", false).limit(1)),
    // Seeing a dashboard is not enough: only its owner or an Editor can keep it, and a Tip names nothing they cannot do.
    can: (c) => anyPlace(c.places, async (actor) => {
      for (const d of await visibleDashboards(actor.workspaceId, c.personId, undefined, true)) if (await mayTakeSnapshot(actor, d.id)) return true;
      return false;
    }),
  },
  deck: {
    used: (c) => has(db().from("decks").select("id").in("workspace_id", c.ids).eq("owner_id", c.personId).limit(1)),
    // Every Role that gets Tips may create.
    can: async () => MADE_DECKS_ON,
  },
  assistant: {
    // Also one disconnected since: they know how.
    used: async (c) => (await has(db().from("assistant_connections").select("person_id").eq("person_id", c.personId).limit(1)))
      || has(db().from("access_keys").select("id").in("workspace_id", c.ids).eq("created_by", c.personId).eq("kind", "assistant").limit(1)),
    can: async (c) => remoteMcpEnabled(c.env),
  },
  "assistant-ideas": {
    knowable: false,
    // Nothing tells what they asked it, so it is sent once.
    used: async () => false,
    // Only with an assistant connected now: neither disconnected nor run out.
    can: async (c) => {
      if (!remoteMcpEnabled(c.env)) return false;
      const today = c.now.toISOString().slice(0, 10);
      return (await has(db().from("assistant_connections").select("person_id").eq("person_id", c.personId).is("revoked_at", null).gte("expires_on", today).limit(1)))
        || has(db().from("access_keys").select("id").in("workspace_id", c.ids).eq("created_by", c.personId).eq("kind", "assistant").is("revoked_at", null).gte("expires_on", today).limit(1));
    },
  },
  "spreadsheet-link": {
    used: (c) => has(db().from("spreadsheet_links").select("id").in("workspace_id", c.ids).eq("person_id", c.personId).limit(1)),
    // The Metric has to be in a Workspace whose Owner left the links on. The demo and Practice Workspaces are not in `places`.
    can: (c) => anyPlace(c.places, async (actor) => (await spreadsheetLinksOn(actor)) && seesAMetricIn(actor)),
  },
  "one-message": {
    used: (c) => has(db().from("deliveries").select("id").in("workspace_id", c.ids).eq("recipient_id", c.personId).eq("kind", "prompt").eq("combined", true).limit(1)),
    // Asked for several Metrics by the same way lately: a Combined Prompt would bring them in one message.
    can: async (c) => {
      const since = new Date(c.now.getTime() - ASKED_DAYS * 86_400_000).toISOString();
      const rows = (await read(db().from("prompts").select("metric_id, source").in("workspace_id", c.ids).eq("submitter_id", c.personId).gte("sent_at", since).limit(500))) ?? [];
      const by = new Map<string, Set<unknown>>();
      for (const r of rows) by.set(r.source as string, (by.get(r.source as string) ?? new Set()).add(r.metric_id));
      return [...by.values()].some((metrics) => metrics.size >= 2);
    },
  },
  "view-link": {
    used: (c) => has(db().from("view_links").select("id").in("workspace_id", c.ids).eq("created_by", c.personId).limit(1)),
    // Only a dashboard's owner may make a View Link.
    can: (c) => has(db().from("dashboards").select("id").in("workspace_id", c.ids).eq("owner_id", c.personId).limit(1)),
  },
  "who-sees-what": {
    // Shares and Groups keep no maker, so the audit trail tells.
    used: (c) => has(db().from("audit_events").select("id").in("workspace_id", c.ids).eq("actor_id", c.personId).in("kind", ["share.granted", "group.created"]).limit(1)),
    // An Owner or Admin of a Workspace with company.
    can: async (c) => {
      const ids = managed(c).map((a) => a.workspaceId);
      return ids.length > 0 && has(db().from("memberships").select("user_id").in("workspace_id", ids).neq("user_id", c.personId).limit(1));
    },
  },
  approval: {
    // An Approve step in a Workflow of a Workspace they manage (the steps are sealed in the row).
    used: async (c) => {
      for (const a of managed(c)) {
        const rows = await openWorkflowRows(a.workspaceId, (await read(db().from("workflows").select("id, config").eq("workspace_id", a.workspaceId))) ?? []);
        for (const r of rows) {
          const steps = (r.config as { steps?: { type?: string }[] } | null)?.steps;
          if (Array.isArray(steps) && steps.some((st) => st?.type === "approve")) return true;
        }
      }
      return false;
    },
    can: async (c) => managed(c).length > 0,
  },
  feeds: {
    used: async (c) => (await has(db().from("feeds").select("person_id").in("workspace_id", c.ids).eq("created_by", c.personId).is("deleted_at", null).limit(1)))
      || has(db().from("access_keys").select("id").in("workspace_id", c.ids).eq("created_by", c.personId).eq("kind", "program").limit(1)),
    can: async (c) => managed(c).length > 0,
  },
  compare: {
    // Made one: a widget of theirs with a comparison chosen.
    used: async (c) => {
      const rows = (await read(db().from("widgets").select("settings").in("workspace_id", c.ids).eq("owner_id", c.personId).limit(500))) ?? [];
      return rows.some((r) => Array.isArray((r.settings as { compare?: unknown } | null)?.compare) && ((r.settings as { compare: unknown[] }).compare.length > 0));
    },
    // A Metric of their own with values for two periods or more.
    can: async (c) => {
      const mine = (await ownMetrics(c)).map((m) => m.id as number);
      if (!mine.length) return false;
      const rows = (await read(db().from("observations").select("metric_id, period_start").in("metric_id", mine).limit(2000))) ?? [];
      const by = new Map<unknown, Set<unknown>>();
      for (const r of rows) by.set(r.metric_id, (by.get(r.metric_id) ?? new Set()).add(r.period_start));
      return [...by.values()].some((p) => p.size >= 2);
    },
  },
  theme: {
    // Every Workspace starts with the standard Theme; one that differs from it is their own.
    used: async (c) => {
      const ids = c.places.filter((a) => a.role === "owner").map((a) => a.workspaceId);
      if (!ids.length) return false;
      const rows = (await read(db().from("themes").select("name, tokens, slides").in("workspace_id", ids))) ?? [];
      return rows.some((t) => t.name !== STARTER_THEME.name || !isDeepStrictEqual(t.tokens, STARTER_THEME.tokens) || !isDeepStrictEqual(t.slides, STARTER_THEME.slides));
    },
    can: async (c) => c.places.some((a) => a.role === "owner"),
  },
};

/** Whether a Tip's rule can tell that it was done; false for one that is sent once. Read by the Installation Admin's counts. */
export const tipKnowable = (id: TipId): boolean => RULES[id].knowable !== false;

/** Which of these Tips the person has done now, by the same per-person rules that decide what to send. For the
 * Installation Admin's counts (tips-results.ts), which acts for no person: reads only that person's own records and
 * returns only ids of Tips, never a record. A person with no real Workspace has done none. */
export async function tipsDoneBy(personId: string, ids: readonly TipId[], opts: { now?: Date; env?: Record<string, string | undefined> } = {}): Promise<Set<TipId>> {
  const places = await tipWorkspaces(personId);
  const done = new Set<TipId>();
  if (!places.length) return done;
  const context: Context = { personId, places, ids: places.map((a) => a.workspaceId), env: opts.env ?? process.env, now: opts.now ?? new Date() };
  for (const id of ids) if (RULES[id].knowable !== false && (await RULES[id].used(context))) done.add(id);
  return done;
}

/** The Tip to send this person now, or null: they get none, it is not time yet, or none fits. Takes a person id and no
 * Actor because it is for Ziffr's own scheduled job, which decides from what that person may see; never call it for a
 * request, and the answer is only ever for that person. Records nothing: the sender records what it sends. */
export async function nextTip(personId: string, opts: { now?: Date; env?: Record<string, string | undefined> } = {}): Promise<Tip | null> {
  const now = opts.now ?? new Date();
  const choice = await read(db().from("tip_choices").select("wants, chosen_at, chosen_where").eq("person_id", personId).maybeSingle());
  if (!choice?.wants) return null;
  const sent = (await read(db().from("tips_sent").select("tip, sent_at").eq("person_id", personId).order("sent_at", { ascending: false }))) ?? [];
  const rhythm = { yesAt: new Date(choice.chosen_at as string), lastSentAt: sent.length ? new Date(sent[0].sent_at as string) : null, sent: sent.length };
  if (now < tipDueAt(rhythm)) return null;
  // A default is no yes: it is checked again each time. One that no longer holds is skipped, not deleted.
  if (choice.chosen_where === "trial_default" && !(await defaultHolds([personId])).length) return null;

  // A sign-in of their own: not a Contact, a Deleted person or a made-up one.
  const who = await read(db().from("profiles").select("id").eq("id", personId).not("auth_user_id", "is", null).is("erased_at", null).is("made_up_in", null).maybeSingle());
  if (!who || (await personBlocked(personId))) return null;
  if (await has(db().from("account_deletions").select("person_id").eq("person_id", personId).not("confirmed_at", "is", null))) return null;
  const places = await tipWorkspaces(personId);
  if (!places.length) return null;

  const context: Context = { personId, places, ids: places.map((a) => a.workspaceId), env: opts.env ?? process.env, now };
  const had = new Set(sent.map((s) => s.tip as string));
  for (const [order, tip] of TIPS.entries()) {
    if (had.has(tip.id) || (await RULES[tip.id].used(context)) || !(await RULES[tip.id].can(context))) continue;
    return order >= FIRST_ROUND && now < tipDueAt({ ...rhythm, later: true }) ? null : tip;
  }
  return null;
}
