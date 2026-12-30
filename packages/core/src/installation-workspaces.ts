// The Workspaces of an Installation (spec 0066; GLOSSARY: Installation Admin, Workspace, Trial Workspace, Workspace
// Limit): for an Installation Admin, each Workspace's name, Owners, kind, dates, limit and counts, and giving a running
// trial more days. Nothing a Workspace holds leaves here: no Metric name, value, note, comment, dashboard or Contact.
// The demo and Practice Workspaces are not listed. A limit is changed by workspace-limits-admin.ts.
import { Forbidden } from "./actor";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { closedByAdmin } from "./installation-workspace-closing";
import { endRunningTrialFor } from "./trial-end";
import { typedNameMatches } from "./installation-typed-name";
import { actingAdmin, assertInstallationAdmin, type InstallationActor } from "./installation-admins";
import { DAY_MS, daysSetting, hostedByCloud } from "./installation-days";
import { ADMIN_ACTIONS_PER_HOUR, knownFilters, noRoles, panelPage, type PanelPage, type RoleCounts } from "./installation-users";
import { settingsInEffect, settingsInEffectStrict } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";
import { trialThen } from "./trials";
import { syncDefaultLimit } from "./workspace-limits";
import { limitRows, type FoundLimit, type WorkspaceLimitRow } from "./workspace-limits-admin";

/** Workspaces one page of the list holds. */
export const WORKSPACES_PER_PAGE = 50;
/** The most days an extension adds, and how far from today a trial may then end: the longest a trial may last. */
export const TRIAL_EXTEND_MAX_DAYS = 30;

/** What a Workspace is: an ordinary one, one with a plan Ziffr Cloud sold, a running trial, a trial that ended, or
 * one closed because its plan was cancelled. */
export type WorkspaceKind = "workspace" | "size" | "trial" | "trial_ended" | "closed";

/** One Workspace as the panel lists it: the limit's row, with its kind, Owners, counts and dates. `deletedAt` is the
 * day an ended or closed one is deleted; `extendable` says whether its trial may be given more days now. */
export type InstallationWorkspace = WorkspaceLimitRow & {
  kind: WorkspaceKind; roles: RoleCounts; owners: { name: string; email: string | null }[];
  /** Its Organisation, or null on a self-hosted Installation. */
  organisation: { organisationId: string; name: string } | null; people: number; dashboards: number;
  createdAt: string; lastUsedAt: string | null; trialEndsAt: string | null; daysLeft: number | null; deletedAt: string | null; extendable: boolean;
  /** Closed by an Installation Admin (nobody signs in, nothing acts; data kept), and whom its members are told to ask. */
  closedByAdmin: boolean; closedContact: string | null;
};

type WorkspaceRow = FoundLimit & {
  created_at: string; last_used_at: string | null; trial_ends_at: string | null; trial_closed_at: string | null; trial_grace_days: number | null;
  closed_because: string | null; deleting_at: string | null; people: number; dashboards: number; total: number;
};

/** The Owners of each of these Workspaces: their name and address, which are account facts. For the panel and the
 * Trial Summary, both for Installation Admins only. */
export async function ownersOf(ids: string[]): Promise<Map<string, { name: string; email: string | null }[]>> {
  const owners = new Map<string, { name: string; email: string | null }[]>();
  if (!ids.length) return owners;
  const { data, error } = await db().from("memberships").select("workspace_id, profiles(name, email, contact_workspace)").in("workspace_id", ids).eq("role", "owner").order("created_at").order("user_id");
  if (error) throw new Error("The Owners could not be read.");
  for (const m of data ?? []) {
    const p = m.profiles as unknown as { name: string; email: string | null; contact_workspace: string | null } | null;
    // A sealed Contact never owns a Workspace; were one to, nothing of it is read here.
    if (!p || p.contact_workspace) continue;
    const id = m.workspace_id as string;
    owners.set(id, [...(owners.get(id) ?? []), { name: p.name, email: p.email }]);
  }
  return owners;
}

/** The Organisation of each of these Workspaces: its id and name, account facts like an Owner's name. The self-hosted
 * Installation's one implicit Organisation is left out, as it says nothing. For Installation Admins only. */
export async function organisationsOf(ids: string[]): Promise<Map<string, { organisationId: string; name: string }>> {
  const out = new Map<string, { organisationId: string; name: string }>();
  if (!ids.length) return out;
  const { data, error } = await db().from("workspaces").select("id, organisations!inner(id, name, implicit)").in("id", ids).eq("organisations.implicit", false);
  if (error) throw new Error("The Organisations could not be read.");
  for (const w of data ?? []) {
    const o = w.organisations as unknown as { id: string; name: string };
    out.set(w.id as string, { organisationId: o.id, name: o.name });
  }
  return out;
}

/** The filters the Workspaces list takes, each a fixed word: a running trial, a running trial ending within 7 days. */
export const WORKSPACE_FILTERS = ["trial", "trial_ending"] as const;
/** One of WORKSPACE_FILTERS. */
export type WorkspaceFilter = (typeof WORKSPACE_FILTERS)[number];

/** For each Workspace, how many people hold each Role. Counts only, no names. */
export async function rolesOfWorkspaces(ids: string[]): Promise<Map<string, RoleCounts>> {
  const out = new Map<string, RoleCounts>();
  if (!ids.length) return out;
  const { data, error } = await db().from("memberships").select("workspace_id, role").in("workspace_id", ids);
  if (error) throw new Error("The Roles could not be read.");
  for (const m of data ?? []) {
    const c = out.get(m.workspace_id as string) ?? noRoles();
    if (m.role in c) c[m.role as keyof RoleCounts] += 1;
    out.set(m.workspace_id as string, c);
  }
  return out;
}

/** One page of Workspaces by name, found by a part of their name or of an Owner's name or address, and whether their
 * limits are Ziffr Cloud's to set. Installation Admins only. */
export async function installationWorkspaces(actor: InstallationActor, query: { search?: unknown; page?: unknown; filter?: unknown; workspaceId?: string } = {}, now = new Date()): Promise<PanelPage<InstallationWorkspace> & { limitsPinned: boolean; filters: WorkspaceFilter[] }> {
  await assertInstallationAdmin(actor);
  await syncDefaultLimit();
  const settings = await settingsInEffect();
  const keeps = trialThen(settings) === "keep";
  const graceNow = daysSetting("ZIFFR_TRIAL_GRACE_DAYS", settings);
  const filters = knownFilters(WORKSPACE_FILTERS, query.filter);
  // `workspaceId` is for the detail page: one row by id. It must be a UUID before it reaches the database.
  if (query.workspaceId !== undefined && !UUID.test(query.workspaceId)) throw new Forbidden();
  const page = await panelPage<WorkspaceRow, InstallationWorkspace>(
    query, WORKSPACES_PER_PAGE,
    (search, offset) => db().rpc("installation_workspaces", { p_search: search, p_filters: filters, p_limit: WORKSPACES_PER_PAGE, p_offset: offset, p_workspace_id: query.workspaceId ?? null }),
    async (found) => {
      const ids = found.map((w) => w.workspace_id);
      const [limits, owners, shut, roles, organisations] = await Promise.all([limitRows(found), ownersOf(ids), closedByAdmin(ids), rolesOfWorkspaces(ids), organisationsOf(ids)]);
      return found.map((w, i) => {
        const ends = w.trial_ends_at ? new Date(w.trial_ends_at) : null;
        const over = ends !== null && ends.getTime() <= now.getTime();
        const kind: WorkspaceKind = w.closed_because === "cancelled" ? "closed" : ends ? (over ? "trial_ended" : "trial") : limits[i].setBy === "cloud" ? "size" : "workspace";
        // As the cleanup counts it: never fewer days than were promised when it closed.
        const grace = w.trial_grace_days === null ? graceNow : Math.max(w.trial_grace_days, graceNow);
        return {
          ...limits[i], kind, roles: roles.get(w.workspace_id) ?? noRoles(), owners: owners.get(w.workspace_id) ?? [], organisation: organisations.get(w.workspace_id) ?? null, people: Number(w.people), dashboards: Number(w.dashboards),
          createdAt: w.created_at, lastUsedAt: w.last_used_at, trialEndsAt: w.trial_ends_at,
          daysLeft: kind === "trial" && ends ? Math.max(0, Math.ceil((ends.getTime() - now.getTime()) / DAY_MS)) : null,
          deletedAt: ends && (kind === "closed" || (kind === "trial_ended" && !keeps)) ? new Date(ends.getTime() + grace * DAY_MS).toISOString() : null,
          closedByAdmin: shut.has(w.workspace_id), closedContact: shut.get(w.workspace_id) ?? null,
          extendable: kind === "trial" && !w.trial_closed_at && !w.deleting_at && !!ends && ends.getTime() + DAY_MS <= now.getTime() + TRIAL_EXTEND_MAX_DAYS * DAY_MS,
        };
      });
    },
    "The Workspaces could not be read.",
  );
  return { ...page, limitsPinned: hostedByCloud(process.env), filters };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The words for each way the database refuses an extension. */
const REFUSED: Record<string, string> = {
  days: `Write a whole number of days from 1 to ${TRIAL_EXTEND_MAX_DAYS}.`,
  limit: `At most ${ADMIN_ACTIONS_PER_HOUR} such actions an hour. Try again later.`,
  not_running: "Only a trial that is still running can be given more days.",
  too_far: `A trial can end at most ${TRIAL_EXTEND_MAX_DAYS} days from today. Add fewer days.`,
};

/** Gives a running trial more days (never past TRIAL_EXTEND_MAX_DAYS from today), the one thing about a trial an
 * Installation Admin changes. Its reminders come again before the new end, and keys and View Links the trial had
 * shortened get their own end date back as far as it allows. An ended trial is not reopened. The Workspace's Audit Log
 * and the Installation's audit record it. Answers the new end. */
export async function extendTrial(actor: InstallationActor, workspaceId: string, days: unknown): Promise<{ endsAt: string }> {
  const me = await actingAdmin(actor);
  if (typeof workspaceId !== "string" || !UUID.test(workspaceId) || workspaceId === DEMO_WORKSPACE_ID) throw new Forbidden();
  const n = typeof days === "number" ? days : typeof days === "string" && /^\d{1,3}$/.test(days.trim()) ? Number(days) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > TRIAL_EXTEND_MAX_DAYS) throw new Error(REFUSED.days);
  const { data, error } = await db().rpc("installation_extend_trial", {
    p_actor: actor.personId, p_actor_on_server: me.onServer, p_actor_name: me.name,
    p_workspace: workspaceId, p_days: n, p_max_days: TRIAL_EXTEND_MAX_DAYS, p_limit: ADMIN_ACTIONS_PER_HOUR,
  });
  if (error) throw new Error("The trial could not be extended. Try again.");
  const row = (data as { result: string; ends_at: string | null }[] | null)?.[0];
  if (row?.result === "forbidden" || row?.result === "gone") throw new Forbidden();
  if (row?.result !== "ok" || !row.ends_at) throw new Error(REFUSED[row?.result ?? ""] ?? "The trial could not be extended. Try again.");
  const endsAt = new Date(row.ends_at).toISOString();
  await recordAudit(workspaceId, actor.personId, { kind: "workspace.trial_extended", object: { type: "workspace", id: workspaceId }, details: { days: n, ends_on: endsAt.slice(0, 10), by: "installation_admin" } });
  return { endsAt };
}

/** What the database may answer instead of ending a trial. */
const NOT_ENDED: Record<string, string> = {
  limit: REFUSED.limit,
  not_running: "Only a trial that is still running can be ended.",
  plan: "This Workspace holds a plan, so it cannot be ended here.",
};

/** Ends a running trial now: the trial's ordinary end (spec 0040), so where trials are not kept it closes at once and is
 * deleted after the grace days. Asks for the Workspace's name typed. The Installation's
 * audit and the Workspace's Audit Log record it. Answers the day it is deleted (null where trials are kept), whether a kept one is held for want of room, and whether
 * its Owner's notice left. */
export async function endTrial(actor: InstallationActor, workspaceId: unknown, typedName: unknown): Promise<{ deletedAt: string | null; held: boolean; ownerTold: boolean }> {
  const me = await actingAdmin(actor);
  if (typeof workspaceId !== "string" || !UUID.test(workspaceId) || workspaceId === DEMO_WORKSPACE_ID) throw new Forbidden();
  // Fail closed: with the settings unreadable nobody knows what the end would do, so nothing is changed.
  const settings = await settingsInEffectStrict();
  const grace = daysSetting("ZIFFR_TRIAL_GRACE_DAYS", settings);
  const found = (await installationWorkspaces(actor, { workspaceId })).rows[0];
  if (!found) throw new Forbidden();
  if (!(await typedNameMatches(actor, found.name, typedName, "workspace"))) throw new Error("Type the Workspace's name exactly as it is shown.");
  const { data, error } = await db().rpc("installation_end_trial", {
    p_actor: actor.personId, p_actor_on_server: me.onServer, p_actor_name: me.name, p_workspace: workspaceId, p_grace_days: grace, p_limit: ADMIN_ACTIONS_PER_HOUR,
  });
  if (error) throw new Error("The trial could not be ended. Try again.");
  const row = (data as { result: string; members_told: boolean }[] | null)?.[0];
  if (row?.result === "forbidden" || row?.result === "gone") throw new Forbidden();
  if (row?.result !== "ok") throw new Error(NOT_ENDED[row?.result ?? ""] ?? "The trial could not be ended. Try again.");
  // Recorded before the end runs, so the Workspace's own log has the line whatever happens next.
  await recordAudit(workspaceId, actor.personId, { kind: "workspace.trial_ended", object: { type: "workspace", id: workspaceId }, details: { by: "installation_admin" } });
  return endRunningTrialFor(workspaceId, row.members_told, settings);
}
