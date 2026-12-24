// Changing a Workspace's settings with an Access Key (GLOSSARY: Access Key, Workspace; issue #3710): the settings of
// the Workspace settings screens, several at once. Every value and every role is checked by the same core setter the
// app's screens call; here is only who may use a key for it, the fields' names, and "all or nothing".
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { setAcceptsOffers } from "./accepts-offers";
import { assertScope, creatorOf, Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { setWorkspaceAppLook } from "./app-look-choice";
import { announcementState, keepingSwitch, workspaceAnnouncementFields, WORKSPACE_ANNOUNCEMENTS_ACTIVE_MAX, WORKSPACE_ANNOUNCEMENTS_TOTAL_MAX } from "./announcement-rules";
import { canonical } from "./api-submissions";
import { auditedAsKey } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { setYearStart } from "./fiscal-year";
import { holdsWhatGoesOut, setHoldWhatGoesOut, setTesters, wouldBeSent } from "./held-sending-settings";
import { setJoinDomain } from "./invitations";
import { setWorkspaceSettableLimit } from "./limits";
import { setAddWithoutAsking } from "./organisation-auto-approval";
import { setPersonalWebhooksAllowed } from "./personal-webhooks";
import { provenSignInAddress } from "./proven-email";
import { setWorkspaceQuietHours } from "./quiet-hours";
import { setDefaultRetention } from "./retention-setting";
import { secretsKey } from "./secrets";
import { setSpreadsheetLinks } from "./spreadsheet-links";
import { createWorkspaceAnnouncement, deleteWorkspaceAnnouncement, updateWorkspaceAnnouncement, workspaceAnnouncements } from "./workspace-announcements";
import { setWorkspaceClock, workspaceClock } from "./workspace-clock";
import {
  renameWorkspace, setAnswerLanguages, setAttainmentMethod, setNumberStyle, setQuickAdd, setWorkspaceProfile, setWorkspaceStage, workspaceProfile,
} from "./workspace-settings";
import { setDefaultFontSet, setDefaultTheme } from "./workspace-themes";

/** One Announcement as a call writes it; the whole of it, checked by the app's own rules. */
export type AnnouncementChange = { text?: unknown; link?: unknown; level?: unknown; starts_at?: unknown; ends_at?: unknown; active?: unknown; dismissible?: unknown };

/** What a call may change; a field left out stays as it is. Values are checked by the setters, not here. */
export type WorkspaceSettingsChange = {
  name?: unknown;
  time_zone?: unknown;
  run_hour?: unknown;
  week_start?: "monday" | "sunday";
  year_start_month?: unknown;
  number_style?: unknown;
  app_look?: unknown;
  stage?: unknown;
  holds_what_goes_out?: unknown;
  /** Needed to stop holding: the token a first call without it was refused with (ConfirmSendingNeeded). */
  confirm_token?: string;
  testers?: unknown;
  profile?: { industry?: unknown; segment?: unknown; country?: unknown; currency?: unknown; employee_band?: unknown; revenue_band?: unknown };
  quiet_hours?: { from_hour?: unknown; to_hour?: unknown; days?: unknown } | null;
  answer_languages?: unknown;
  attainment_method?: unknown;
  quick_add?: unknown;
  font_set?: string | null;
  default_theme?: string;
  spreadsheet_links_on?: boolean;
  personal_webhooks_allowed?: boolean;
  default_retention?: unknown;
  limits?: Record<string, unknown>;
  announcements?: { add?: AnnouncementChange[]; change?: (AnnouncementChange & { id: string })[]; remove?: string[] };
  accepts_offers?: boolean;
  domain_joining?: boolean;
  add_without_asking?: boolean;
};

type Step = (as: Actor) => Promise<unknown>;

/** All an assistant's sign-in may change: how the Workspace is named, dated, counted and looks. Everything else can send,
 * open access, delete or end something, and text an assistant reads could talk it into that. */
const ASSISTANT_FIELDS: ReadonlySet<string> = new Set<keyof WorkspaceSettingsChange>([
  "name", "time_zone", "run_hour", "week_start", "year_start_month", "number_style", "attainment_method", "profile", "app_look", "font_set", "default_theme",
]);

/** How the call came in: `assistant` says an assistant made it (the remote MCP Server), whatever kind of key it holds. */
export type WorkspaceSettingsCall = { assistant?: boolean };

/** Refuses any other field to an assistant: a call said to be one, or a key that is not a program's. The kind is read from
 * the key's own row, whatever the Actor says, and a missing or unreadable row is refused like an assistant's. */
async function assertAssistantFields(actor: KeyActor, input: WorkspaceSettingsChange, call: WorkspaceSettingsCall): Promise<void> {
  const other = Object.entries(input).filter(([field, value]) => value !== undefined && !ASSISTANT_FIELDS.has(field)).map(([field]) => field);
  if (!other.length) return;
  const { data } = await db().from("access_keys").select("kind").eq("id", Number(actor.key.id)).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (call.assistant || data?.kind !== "program") throw new Forbidden(`An assistant's sign-in does not change ${other.join(", ")}: do that in Ziffr, under Workspace settings.`);
}

const CONFIRM_MINUTES = 10;

/** Ending Hold what goes out was asked for without a token that fits: nothing was changed. Carries what would be sent
 * (counts only, no names) and the token the second call sends back. */
export class ConfirmSendingNeeded extends Refused {
  constructor(readonly wouldBeSent: string[], readonly token: string) {
    super(`Nothing was changed. Ending the hold does this:\n${wouldBeSent.map((line) => `- ${line}`).join("\n")}\nTell the user. To go on, send the same change again with confirm_token "${token}" within ${CONFIRM_MINUTES} minutes.`);
  }
}

/** What a confirmation is for: what was shown, the change asked for, and the switch of the hold it would undo. */
type Confirmed = { lines: string[]; change: string; switchedAt: string | null };

/** What a confirmation asked for this input has to say now. */
async function confirmedNow(as: Actor, input: WorkspaceSettingsChange): Promise<Confirmed> {
  const change = { ...input };
  delete change.confirm_token;
  const [lines, row] = await Promise.all([wouldBeSent(as), db().from("workspaces").select("hold_switched_at").eq("id", as.workspaceId).single()]);
  if (row.error) throw new Error("When the hold was switched could not be read.");
  return { lines, change: createHash("sha256").update(canonical(change)).digest("base64url"), switchedAt: (row.data.hold_switched_at as string | null) ?? null };
}

/** Signs what was confirmed, for one key of one Workspace until `expires`; keyed by the Installation's secret, set apart by a label. */
function confirmation(actor: KeyActor, what: Confirmed, expires: number): string {
  const base = secretsKey() ?? Buffer.from(process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", "utf8");
  if (base.length === 0) throw new Error("No secret to sign the confirmation with.");
  const key = createHmac("sha256", base).update("ziffr-hold-end").digest();
  return `${expires}.${createHmac("sha256", key).update(JSON.stringify([actor.workspaceId, actor.key.id, what.lines, what.change, what.switchedAt, expires])).digest("base64url")}`;
}

/** Passes only with a token signed here for this Workspace, key, change, list and switch of the hold, not yet expired. */
async function assertConfirmed(actor: KeyActor, as: Actor, input: WorkspaceSettingsChange): Promise<void> {
  const what = await confirmedNow(as, input);
  const token: unknown = input.confirm_token;
  const now = Date.now();
  if (typeof token === "string") {
    const expires = Number(token.split(".")[0]);
    if (Number.isSafeInteger(expires) && expires > now && expires <= now + CONFIRM_MINUTES * 60_000) {
      const given = Buffer.from(token);
      const right = Buffer.from(confirmation(actor, what, expires));
      if (given.length === right.length && timingSafeEqual(given, right)) return;
    }
  }
  throw new ConfirmSendingNeeded(what.lines, confirmation(actor, what, now + CONFIRM_MINUTES * 60_000));
}

const announcement = ({ starts_at, ends_at, ...rest }: AnnouncementChange) => ({ ...rest, startsAt: starts_at, endsAt: ends_at });

/** The database counts Announcements as each is written, so what a call would leave behind is counted before the first
 * write, and an id named twice (or unknown) is refused. Answers the changes in the order that never passes a limit on the way. */
async function countAnnouncements(actor: Actor, add: AnnouncementChange[], change: (AnnouncementChange & { id: string })[], remove: string[]) {
  const rows = await workspaceAnnouncements(actor);
  const after = new Map(rows.map((r) => [r.id, r as { active: boolean; endsAt: string | null; startsAt: string | null }]));
  const ids = [...remove, ...change.map((c) => c.id)];
  if (new Set(ids).size !== ids.length) throw new Refused("Name each Announcement only once.");
  if (ids.some((id) => !after.has(id))) throw new Forbidden("That Announcement does not exist.");
  for (const id of remove) after.delete(id);
  const on = (a: { active: boolean; endsAt: string | null; startsAt: string | null }) => ["running", "scheduled"].includes(announcementState(a, new Date()));
  const changed = change.map((c) => {
    const { id, ...rest } = c;
    const next = workspaceAnnouncementFields(keepingSwitch(announcement(rest), after.get(id)!.active));
    after.set(id, next);
    return { change: c, on: on(next) };
  });
  const added = add.map((a) => workspaceAnnouncementFields(announcement(a)));
  const all = [...after.values(), ...added];
  if (all.filter(on).length > WORKSPACE_ANNOUNCEMENTS_ACTIVE_MAX) throw new Refused(`At most ${WORKSPACE_ANNOUNCEMENTS_ACTIVE_MAX} Announcements can be on at once. Switch one off or delete one first.`);
  if (add.length && all.length > WORKSPACE_ANNOUNCEMENTS_TOTAL_MAX) throw new Refused(`A Workspace can keep at most ${WORKSPACE_ANNOUNCEMENTS_TOTAL_MAX} Announcements. Delete some that are over first.`);
  // Those switched off or ended first, so the number on only grows towards the final, allowed one.
  return changed.sort((a, b) => Number(a.on) - Number(b.on)).map((c) => c.change);
}

/** The setter calls a change stands for, in the order they are written: Announcements first, because the database may still
 * refuse one (another write at the same moment), and then nothing else has been written yet. */
async function stepsFor(actor: Actor, input: WorkspaceSettingsChange, confirm: (as: Actor) => Promise<void>): Promise<Step[]> {
  const steps: Step[] = [];
  const on = <K extends keyof WorkspaceSettingsChange>(field: K, run: (as: Actor, value: Exclude<WorkspaceSettingsChange[K], undefined>) => Promise<unknown>) => {
    const value = input[field];
    if (value !== undefined) steps.push((as) => run(as, value as Exclude<WorkspaceSettingsChange[K], undefined>));
  };
  const { add = [], change = [], remove = [] } = input.announcements ?? {};
  const ordered = add.length || change.length || remove.length ? await countAnnouncements(actor, add, change, remove) : [];
  for (const id of remove) steps.push((as) => deleteWorkspaceAnnouncement(as, id));
  for (const { id, ...rest } of ordered) steps.push((as) => updateWorkspaceAnnouncement(as, id, announcement(rest)));
  for (const a of add) steps.push((as) => createWorkspaceAnnouncement(as, announcement(a)));

  on("name", renameWorkspace);
  if (input.time_zone !== undefined || input.run_hour !== undefined || input.week_start !== undefined) {
    const now = await workspaceClock(actor);
    const clock = {
      timeZone: (input.time_zone ?? now.timeZone) as string,
      runHour: (input.run_hour ?? now.runHour) as number,
      weekStart: input.week_start === undefined ? undefined : input.week_start === "monday" ? 1 : input.week_start === "sunday" ? 0 : input.week_start,
    };
    steps.push((as) => setWorkspaceClock(as, clock));
  }
  on("year_start_month", setYearStart);
  on("number_style", setNumberStyle);
  on("app_look", setWorkspaceAppLook);
  on("stage", setWorkspaceStage);
  if (input.profile) {
    const { employee_band, revenue_band, ...rest } = input.profile;
    // A field left out keeps its value; the setter itself replaces the whole profile.
    const profile = {
      ...(await workspaceProfile(actor)), ...rest,
      ...(employee_band !== undefined ? { employeeBand: employee_band } : {}), ...(revenue_band !== undefined ? { revenueBand: revenue_band } : {}),
    };
    steps.push((as) => setWorkspaceProfile(as, profile));
  }
  on("quiet_hours", (as, q) => setWorkspaceQuietHours(as, q && { fromHour: q.from_hour, toHour: q.to_hour, days: q.days }));
  on("answer_languages", setAnswerLanguages);
  on("attainment_method", setAttainmentMethod);
  on("quick_add", setQuickAdd);
  on("font_set", setDefaultFontSet);
  on("default_theme", (as, id) => setDefaultTheme(as, /^\d{1,15}$/.test(id) ? Number(id) : 0));
  on("spreadsheet_links_on", setSpreadsheetLinks);
  on("personal_webhooks_allowed", setPersonalWebhooksAllowed);
  on("default_retention", setDefaultRetention);
  for (const [key, value] of Object.entries(input.limits ?? {})) steps.push((as) => setWorkspaceSettableLimit(as, key, value));
  on("accepts_offers", setAcceptsOffers);
  if (input.domain_joining !== undefined) {
    // The domain is the creator's own verified one, as on the screen: a call can never name a domain.
    const email = input.domain_joining ? await provenSignInAddress(actor.personId) : null;
    steps.push((as) => setJoinDomain(as, email, input.domain_joining!));
  }
  on("add_without_asking", setAddWithoutAsking);
  on("testers", setTesters);
  // Asked only while checking, before anything is written: what the call itself writes must not undo its own confirmation.
  on("holds_what_goes_out", async (as, v) => {
    if (v === false && as.checkOnly && (await holdsWhatGoesOut(as))) await confirm(as);
    return setHoldWhatGoesOut(as, v, { confirmed: true });
  });
  return steps;
}

/** A save failed after all settings had passed their checks: some may be saved. Never the answer to keep for a repeat. */
export class PartlySaved extends Error {
  constructor(cause: unknown) {
    super("Saving failed, and some of these settings may be saved. Read the Workspace's settings before you send the change again.", { cause });
  }
}

/** Changes the settings of the key's Workspace as its creator (scope workspace:write). The creator must be an Owner or Admin now,
 * and each setting asks for the role it asks for in the app. An assistant's sign-in changes only ASSISTANT_FIELDS, and ending
 * Hold what goes out takes two calls (ConfirmSendingNeeded). All settings are checked before the first is written, so a
 * refused call changes nothing (PartlySaved if a save itself fails); the Audit Log names the key. */
export async function changeWorkspaceSettingsWithKey(actor: KeyActor, input: WorkspaceSettingsChange, call: WorkspaceSettingsCall = {}): Promise<void> {
  assertScope(actor, "workspace:write");
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins change the Workspace's settings.");
  const creator = creatorOf(actor);
  refuseInDemo(creator);
  await assertAssistantFields(actor, input, call);
  await auditedAsKey(Number(actor.key.id), async () => {
    const steps = await stepsFor(creator, input, (as) => assertConfirmed(actor, as, input));
    if (!steps.length) throw new Refused("Send at least one setting to change.");
    for (const step of steps) await step({ ...creator, checkOnly: true });
    try {
      for (const step of steps) await step(creator);
    } catch (e) {
      console.error("Workspace settings: a save failed after the checks", e);
      throw new PartlySaved(e);
    }
  });
}
