// What a program may read about a Workspace (GLOSSARY: Workspace, Prompt; ticket #614): its clock and the creator's
// reach, so an assistant can set "ask me at 13:00" in the right time zone, and its settings. Read only, and never more
// than the key's creator sees on the settings screens in the app.
import { assertScope, creatorOf, type Actor, type KeyActor } from "./actor";
import { AFTER_A_YES_OFFERED } from "./after-a-yes-switch";
import { workspaceAppLook } from "./app-look-choice";
import type { AppLook } from "./app-look";
import { db } from "./db";
import { workspaceSettableLimits } from "./limits";
import type { LimitKey } from "./limit-levels";
import { addWithoutAskingState } from "./organisation-auto-approval";
import { defaultRetention } from "./retention-setting";
import type { Retention } from "./retention-rules";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspaceAnnouncements } from "./workspace-announcements";
import { workspaceDeletionNotice } from "./workspace-deletion-request";
import { workspaceEncrypted } from "./workspace-keys";
import { workspaceSettingsOf } from "./workspace-row";
import { reachOf } from "./prompt-reach";
import { workspaceClock } from "./workspace-clock";
import { workspaceAnswerLanguages, workspaceAttainmentMethod, workspaceName, workspaceProfile, workspaceQuickAdd, workspaceStage } from "./workspace-settings";

/** Reading needs metrics:read; a key that may change the settings reads what it changes, so its PATCH can answer. */
function assertMayRead(actor: Actor | KeyActor): void {
  if (!actor.key?.scopes.includes("workspace:write")) assertScope(actor, "metrics:read");
}

/** The Workspace's time zone, the hour its Workflows ask at, its week start, and the ways the key's creator can be reached now. */
export async function workspaceReach(actor: Actor | KeyActor): Promise<{ time_zone: string; run_hour: number; week_start: "monday" | "sunday"; reached_by: ("email" | "slack" | "teams" | "telegram")[] }> {
  assertMayRead(actor);
  const [clock, reach] = await Promise.all([workspaceClock({ personId: actor.personId, workspaceId: actor.workspaceId, role: "member" }), reachOf(actor.workspaceId, actor.personId)]);
  return { time_zone: clock.timeZone, run_hour: clock.runHour, week_start: clock.weekStart === 0 ? "sunday" : "monday", reached_by: (["email", "slack", "teams", "telegram"] as const).filter((w) => reach[w]) };
}

/** Quiet hours as the Workspace's default holds them: hours 0 to 23, days 0 (Sunday) to 6. */
type QuietDefault = { from_hour: number; to_hour: number; days: number[]; time_zone: string | null };

/** The settings every member except a Guest sees on the settings screens. */
export type MemberSettings = {
  stage: string | null;
  holds_what_goes_out: boolean;
  profile: { industry: string | null; segment: string | null; country: string | null; currency: string | null; employee_band: string | null; revenue_band: string | null };
  quiet_hours: QuietDefault | null;
  answer_languages: string[];
  attainment_method: "ratio" | "distance";
  quick_add: boolean;
  assistants_act_after_yes: boolean | null;
  font_set: string | null;
  default_theme: { id: string; name: string } | null;
  ask_ziffr_active: boolean;
  spreadsheet_links_on: boolean;
  personal_webhooks_allowed: boolean;
};

/** The settings only Owners and Admins see. No names of people, no key and no part of one. */
export type AdminSettings = {
  default_retention: Retention | null;
  limits: { key: LimitKey; label: string; unit: string; set: number | null; effective: number; ceiling: number }[];
  announcements: { id: string; text: string; link: { href: string; label: string } | null; level: string; starts_at: string | null; ends_at: string | null; active: boolean; dismissible: boolean; state: string }[];
  ask_ziffr: { provider: string; enabled: boolean; memory: string; quality: string; changes_from_chat: boolean; questions_per_person_per_day: number; questions_per_day: number } | null;
  accepts_offers: boolean;
  deletion_scheduled_at: string | null;
};

/** The settings only Owners see. */
export type OwnerSettings = { join_domain: string | null; encrypted: boolean; add_without_asking: boolean | null };

/** A Workspace's id, name and settings as the actor may see them. A null group is one their role does not see. */
export type WorkspaceSettings = { id: string; name: string; app_look: AppLook | null; settings: MemberSettings | null; admin_settings: AdminSettings | null; owner_settings: OwnerSettings | null };

/** The settings of the actor's Workspace, never more than the settings screens show the person (a key: its creator).
 * Every member gets the name and the App Look, which they wear. A Guest, whom the General settings turn away, gets no
 * more. The Admin settings are for Owners and Admins, the Owner settings for Owners; the demo shows neither. Secrets,
 * plan and billing, and other people (names, addresses, who switched what) are never read. */
export async function workspaceSettings(actor: Actor | KeyActor): Promise<WorkspaceSettings> {
  assertMayRead(actor);
  // The checks above and below are the permission checks; the core reads take the key's creator.
  const person = creatorOf(actor);
  const demo = person.workspaceId === DEMO_WORKSPACE_ID;
  const owner = person.role === "owner";
  const admin = owner || person.role === "admin";
  const [name, look] = await Promise.all([workspaceName(person), workspaceAppLook(person)]);
  const base = { id: person.workspaceId, name, app_look: look };
  if (person.role === "guest") return { ...base, settings: null, admin_settings: null, owner_settings: null };

  const ws = person.workspaceId;
  const [row, shared, stage, profile, quiet, theme, ask, languages, attainment, quickAdd] = await Promise.all([
    db().from("workspaces").select("hold_sending, accepts_offers, personal_webhooks_allowed, join_domain, assistants_act_after_yes").eq("id", ws).single(),
    workspaceSettingsOf(ws),
    workspaceStage(person),
    workspaceProfile(person),
    db().from("quiet_hours").select("from_hour, to_hour, days, time_zone").eq("workspace_id", ws).is("person_id", null).maybeSingle(),
    db().from("themes").select("id, name").eq("workspace_id", ws).eq("is_default", true).limit(1),
    db().from("workspace_model_keys").select("provider, enabled, chat_writes, ask_memory, ask_quality, daily_cap_person, daily_cap_workspace").eq("workspace_id", ws).maybeSingle(),
    workspaceAnswerLanguages(person),
    workspaceAttainmentMethod(person),
    workspaceQuickAdd(person),
  ]);
  if (row.error || quiet.error || theme.error || ask.error) throw new Error("The settings could not be read. Try again in a moment.");
  const q = quiet.data;
  const key = ask.data;
  const settings: MemberSettings = {
    stage,
    holds_what_goes_out: row.data.hold_sending === true,
    profile: { industry: profile.industry, segment: profile.segment, country: profile.country, currency: profile.currency, employee_band: profile.employeeBand, revenue_band: profile.revenueBand },
    quiet_hours: q ? { from_hour: Number(q.from_hour), to_hour: Number(q.to_hour), days: [...(q.days as number[])].sort((a, b) => a - b), time_zone: (q.time_zone as string | null) ?? null } : null,
    answer_languages: [...languages.languages],
    attainment_method: attainment,
    quick_add: quickAdd,
    assistants_act_after_yes: AFTER_A_YES_OFFERED && !demo ? row.data.assistants_act_after_yes === true : null,
    font_set: (shared?.font_set as string | null | undefined) ?? null,
    default_theme: theme.data?.[0] ? { id: String(theme.data[0].id), name: String(theme.data[0].name) } : null,
    ask_ziffr_active: key?.enabled === true,
    spreadsheet_links_on: !shared?.spreadsheet_links_off,
    personal_webhooks_allowed: row.data.personal_webhooks_allowed === true,
  };
  if (!admin || demo) return { ...base, settings, admin_settings: null, owner_settings: null };

  const [retention, limits, announcements, deletion] = await Promise.all([defaultRetention(person), workspaceSettableLimits(person), workspaceAnnouncements(person), workspaceDeletionNotice(person)]);
  const admin_settings: AdminSettings = {
    default_retention: retention,
    limits: limits.map((l) => ({ key: l.key, label: l.label, unit: l.unit, set: l.set, effective: l.effective, ceiling: l.ceiling })),
    announcements: announcements.map((a) => ({ id: a.id, text: a.text, link: a.link, level: a.level, starts_at: a.startsAt, ends_at: a.endsAt, active: a.active, dismissible: a.dismissible, state: a.state })),
    ask_ziffr: key ? { provider: String(key.provider), enabled: key.enabled === true, memory: String(key.ask_memory), quality: String(key.ask_quality), changes_from_chat: key.chat_writes === true, questions_per_person_per_day: Number(key.daily_cap_person), questions_per_day: Number(key.daily_cap_workspace) } : null,
    accepts_offers: row.data.accepts_offers === true,
    deletion_scheduled_at: deletion?.runAt ?? null,
  };
  if (!owner) return { ...base, settings, admin_settings, owner_settings: null };

  const [encrypted, withoutAsking] = await Promise.all([workspaceEncrypted(person), addWithoutAskingState(person)]);
  return { ...base, settings, admin_settings, owner_settings: { join_domain: (row.data.join_domain as string | null) ?? null, encrypted, add_without_asking: withoutAsking.available ? withoutAsking.on : null } };
}
