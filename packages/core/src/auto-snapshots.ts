// Automatic Snapshots (spec 0013, ticket #176; spec 0020; GLOSSARY: Snapshot, Lock, Workflow). A dashboard's owner
// may have it take a Snapshot of every week, month, quarter, half-year or year by itself. The daily run of each workspace (spec 0005) takes the
// Snapshot of the last complete period as soon as everything on the dashboard is in (closing.ts), and of the latest
// period that ended the set number of days ago, which is an older one when the wait is longer than the period. No
// further back is filled in. It is taken in the owner's name, as a
// draft, with what the owner sees, and the owner is told it is ready to write up. A period is taken once: one that
// exists, or existed and was deleted, is not taken again. It is the period's Closing Snapshot; an interim one taken by
// hand before does not count (spec 0139).
import { addDays, parseISO } from "date-fns";
import { Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { dashboardRole } from "./dashboards";
import { db } from "./db";
import { personBlockedIn } from "./user-block";
import { deliverNotice } from "./deliveries";
import { completePeriods, SNAPSHOT_PERIOD_KINDS, type SnapshotPeriod, type SnapshotPeriodKind } from "./snapshot-periods";
import { snapshotWidgets, takeSnapshot } from "./snapshots";
import { DEMO_WORKSPACE_ID } from "./team";
import { yearStartOf } from "./fiscal-year";
import { isoDay } from "./iso-day";
import { DEFAULT_WAIT_DAYS, periodsAllIn } from "./closing";

/** The longest a dashboard may wait after a period ends before taking its Snapshot, in days. */
export const MAX_WAIT_DAYS = 60;

/** How a dashboard takes its Snapshots by itself: every week, month, quarter, half-year or year, or never (null). */
export type AutoSnapshots = { every: SnapshotPeriodKind | null; waitDays: number };

/** What taking a Snapshot by itself sets off: telling the dashboard's owner. Tests may pass their own. */
export type AutoSnapshotEffects = {
  /** Tells a person, from Ziffr itself, that a Snapshot is ready to write up. */
  notify: (ws: string, n: { recipientId: string; subject: string; text: string; link: string }) => Promise<void>;
};

const effectsOfCore: AutoSnapshotEffects = { notify: (ws, n) => deliverNotice(ws, { ...n, senderId: null }) };

/** Sets whether and how often a dashboard takes Snapshots by itself. Only its owner: they are taken in their name. A change is audited. */
export async function setAutoSnapshots(actor: Actor, dashboardId: number, setting: { every: unknown; waitDays: unknown }): Promise<void> {
  if (!Number.isInteger(dashboardId)) throw new Forbidden();
  if ((await dashboardRole(actor, dashboardId)) !== "owner") throw new Forbidden();
  const every = setting?.every === null || setting?.every === "" ? null : String(setting?.every);
  if (every !== null && !SNAPSHOT_PERIOD_KINDS.includes(every as SnapshotPeriodKind)) throw new Error("Pick week, month, quarter, half-year or year, or none.");
  const waitDays = Math.round(Number(setting?.waitDays));
  if (!Number.isFinite(waitDays) || waitDays < 0 || waitDays > MAX_WAIT_DAYS) throw new Error(`Wait between 0 and ${MAX_WAIT_DAYS} days.`);
  const { data: was } = await db().from("dashboards").select("name, snapshot_every, snapshot_wait_days").eq("id", dashboardId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!was) throw new Forbidden();
  const { error } = await db().from("dashboards").update({ snapshot_every: every, snapshot_wait_days: waitDays }).eq("id", dashboardId).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The setting could not be saved.");
  if (was.snapshot_every === every && Number(was.snapshot_wait_days) === waitDays) return;
  await audit(actor, { kind: "dashboard.auto_snapshots_set", object: { type: "dashboard", id: dashboardId, name: String(was.name) }, details: { every_before: was.snapshot_every ?? null, every, wait_days_before: Number(was.snapshot_wait_days), wait_days: waitDays } });
}

/** Takes the Snapshots that are due in one workspace on one day (yyyy-mm-dd, in its own time zone). Never in the
 * demo, never of an Archived Dashboard. A dashboard whose Snapshot fails is skipped and the others go on. Returns how many were taken and failed. */
export async function takeDueSnapshots(workspaceId: string, today: string, effects: AutoSnapshotEffects = effectsOfCore): Promise<{ taken: number; failed: number }> {
  // Visitors share the demo; its Snapshots come with its reset (demo-snapshots.ts), never from the clock.
  if (workspaceId === DEMO_WORKSPACE_ID) return { taken: 0, failed: 0 };
  const { data: dashboards } = await db().from("dashboards").select("id, name, owner_id, snapshot_every, snapshot_wait_days").eq("workspace_id", workspaceId).not("snapshot_every", "is", null).is("archived_at", null).order("id");
  let taken = 0;
  let failed = 0;
  const yearStart = await yearStartOf(workspaceId);
  const ownerOf = async (personId: string): Promise<Actor | null> => {
    const { data: member } = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
    return member ? { personId, workspaceId, role: member.role as Actor["role"] } : null;
  };
  for (const d of dashboards ?? []) {
    const kind = d.snapshot_every as SnapshotPeriodKind;
    const wait = Number(d.snapshot_wait_days ?? DEFAULT_WAIT_DAYS);
    // Newest first. The longest wait reaches back this many periods of the shortest length, a week.
    const periods = completePeriods(kind, today, Math.ceil(MAX_WAIT_DAYS / 7) + 1, yearStart);
    const newest = periods[0];
    const latestDue = periods.find((p) => today >= isoDay(addDays(parseISO(p.end), wait)));
    // Once per period: a Closing one there is, or one deleted, is not taken again. An interim one never stands in its way.
    const free = async (p: SnapshotPeriod) => !(await db().from("dashboard_snapshots").select("id", { count: "exact", head: true }).eq("dashboard_id", d.id).eq("period_kind", p.kind).eq("period_start", p.start).eq("interim", false)).count;
    const due: SnapshotPeriod[] = [];
    if (latestDue && (await free(latestDue))) due.push(latestDue);
    if (newest !== latestDue && (await free(newest))) {
      try {
        // As the owner sees the dashboard now: the same Metrics, Tag widgets included, as a Snapshot by hand would keep.
        const owner = await ownerOf(d.owner_id as string);
        if (owner && (await periodsAllIn(workspaceId, owner.personId, (await snapshotWidgets(owner, d.id as number)).metricIds, [newest], yearStart)).size) due.push(newest);
      } catch {
        // It cannot be said that all is in: nothing is taken early, the next run asks again, the others go on.
        failed++;
      }
    }
    for (const p of due) {
      // In the owner's name, with their role in the workspace and what they see.
      const owner = await ownerOf(d.owner_id as string);
      if (!owner) { failed++; break; }
      // An Organisation Block holds the owner: no Snapshot is taken in their name now. Only the latest due period and the newest are looked at, so if the block outlasts a period its Snapshot is never taken; the owner can take it by hand once they are back.
      if (await personBlockedIn(d.owner_id as string, workspaceId)) break;
      let id: number;
      try {
        id = await takeSnapshot(owner, d.id as number, { kind: p.kind, start: p.start }, { automatic: true, today });
        taken++;
      } catch {
        // Such as a Metric on it the owner does not see: they can take it by hand once that is sorted out.
        failed++;
        continue;
      }
      try {
        await effects.notify(workspaceId, {
          recipientId: owner.personId,
          subject: `Snapshot of ${p.label} ready to write up`,
          text: `Ziffr took the Snapshot of ${p.label} of your dashboard ${d.name}. Write its introduction and headlines, then show it to everyone who may open the dashboard.`,
          link: `/dashboards/${d.id}/snapshots/${id}`,
        });
      } catch {
        // The Snapshot is there either way; it shows as a draft in the dashboard's Snapshots.
        console.error("Automatic Snapshot: the owner could not be told");
      }
    }
  }
  return { taken, failed };
}
