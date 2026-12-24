// Changing a Workspace's settings with an Access Key (GLOSSARY: Access Key, Workspace; issue #3710): the settings of
// the Workspace settings screens, several at once. Every value and every role is checked by the same core setter the
// app's screens call; here is only who may use a key for it, the fields' names, and "all or nothing".
import { setAcceptsOffers } from "./accepts-offers";
import { assertScope, creatorOf, Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { setWorkspaceAppLook } from "./app-look-choice";
import { setAskMemory, setAskQuality } from "./ask-dialog";
import { setAskCaps } from "./ask-usage";
import { workspaceSettings } from "./api-workspace";
import { auditedAsKey } from "./audit-log";
import { refuseInDemo } from "./demo";
import { setYearStart } from "./fiscal-year";
import { setHoldWhatGoesOut, setTesters } from "./held-sending-settings";
import { setJoinDomain } from "./invitations";
import { setWorkspaceSettableLimit } from "./limits";
import { setChatWrites, setModelKeyEnabled } from "./model-key";
import { setAddWithoutAsking } from "./organisation-auto-approval";
import { setPersonalWebhooksAllowed } from "./personal-webhooks";
import { verifiedSignInAddress } from "./practice";
import { setWorkspaceQuietHours } from "./quiet-hours";
import { setDefaultRetention } from "./retention-setting";
import { setSpreadsheetLinks } from "./spreadsheet-links";
import { createWorkspaceAnnouncement, deleteWorkspaceAnnouncement, updateWorkspaceAnnouncement } from "./workspace-announcements";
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
  /** Needed, and true, to stop holding: what waited is sent from then on. */
  confirm_sending?: boolean;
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
  ask_ziffr?: { enabled?: boolean; changes_from_chat?: boolean; memory?: string; quality?: string; questions_per_person_per_day?: number; questions_per_day?: number };
  accepts_offers?: boolean;
  domain_joining?: boolean;
  add_without_asking?: boolean;
};

type Step = (as: Actor) => Promise<unknown>;

const announcement = ({ starts_at, ends_at, ...rest }: AnnouncementChange) => ({ ...rest, startsAt: starts_at, endsAt: ends_at });

/** The setter calls a change stands for, in the order they are written: Announcements first, because the database may still
 * refuse one (the limit on how many are on), and then nothing else has been written yet. */
async function stepsFor(actor: Actor, input: WorkspaceSettingsChange): Promise<Step[]> {
  const steps: Step[] = [];
  const on = <K extends keyof WorkspaceSettingsChange>(field: K, run: (as: Actor, value: Exclude<WorkspaceSettingsChange[K], undefined>) => Promise<unknown>) => {
    const value = input[field];
    if (value !== undefined) steps.push((as) => run(as, value as Exclude<WorkspaceSettingsChange[K], undefined>));
  };
  const { add = [], change = [], remove = [] } = input.announcements ?? {};
  for (const id of remove) steps.push((as) => deleteWorkspaceAnnouncement(as, id));
  for (const { id, ...rest } of change) steps.push((as) => updateWorkspaceAnnouncement(as, id, announcement(rest)));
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
    const email = input.domain_joining ? await verifiedSignInAddress(actor.personId) : null;
    steps.push((as) => setJoinDomain(as, email, input.domain_joining!));
  }
  on("add_without_asking", setAddWithoutAsking);
  on("testers", setTesters);
  on("holds_what_goes_out", (as, v) => setHoldWhatGoesOut(as, v, { confirmed: input.confirm_sending === true }));

  const ask = input.ask_ziffr;
  if (ask && Object.keys(ask).length) {
    const now = (await workspaceSettings(actor)).admin_settings?.ask_ziffr;
    if (!now) throw new Refused("There is no key yet. Add one first, in the app.");
    if (ask.enabled === false && ask.changes_from_chat === true) throw new Refused("Switch Ask Ziffr on first.");
    if (ask.enabled !== undefined) steps.push((as) => setModelKeyEnabled(as, ask.enabled!));
    // Switching both on at once: the first step's check covers this one, which would otherwise see Ask Ziffr still off.
    if (ask.changes_from_chat !== undefined) steps.push(async (as) => { if (!(as.checkOnly && ask.enabled === true)) await setChatWrites(as, ask.changes_from_chat!); });
    if (ask.memory !== undefined) steps.push((as) => setAskMemory(as, ask.memory as Parameters<typeof setAskMemory>[1]));
    if (ask.quality !== undefined) steps.push((as) => setAskQuality(as, ask.quality as Parameters<typeof setAskQuality>[1]));
    if (ask.questions_per_person_per_day !== undefined || ask.questions_per_day !== undefined) {
      const caps = { person: ask.questions_per_person_per_day ?? now.questions_per_person_per_day, workspace: ask.questions_per_day ?? now.questions_per_day };
      steps.push((as) => setAskCaps(as, caps));
    }
  }
  return steps;
}

/** Changes the settings of the key's Workspace as its creator (scope workspace:write). The creator must be an Owner or Admin now,
 * and each setting asks for the role it asks for in the app. All settings are checked before the first is written, so a
 * refused call changes nothing; the Audit Log names the key. */
export async function changeWorkspaceSettingsWithKey(actor: KeyActor, input: WorkspaceSettingsChange): Promise<void> {
  assertScope(actor, "workspace:write");
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins change the Workspace's settings.");
  const creator = creatorOf(actor);
  refuseInDemo(creator);
  await auditedAsKey(Number(actor.key.id), async () => {
    const steps = await stepsFor(creator, input);
    if (!steps.length) throw new Refused("Send at least one setting to change.");
    for (const step of steps) await step({ ...creator, checkOnly: true });
    for (const step of steps) await step(creator);
  });
}
