// The Offers in a Workspace Export (GLOSSARY: Offer, Offered Metric, Workspace Export; spec 0088 ticket 12): the Offers this
// Workspace makes and the ones made to it, as records of who offers what to whom, and never a value. A Metric offered to this
// Workspace is not one of its own Metrics: the file holds no number of it, and the import makes no Offer.
// Security: only what the exporting person sees. A made Offer is listed for a Metric that is in the file (so one the person sees);
// the other Workspace is named as the Offers screen names it to the same person. A received Offer is listed by Metric name only
// when the read function lets this person read that Metric as a member (a hidden or ended one is nowhere in the file), and
// the name is all that is taken from it. Nothing is listed while the Installation has Offers off.
import { db } from "./db";
import { offersAreOn } from "./accepts-offers";
import { carriesInOffer, isOrdinaryWorkspace, memberRoles, offerHolds, readOfferedMetrics, standsBehind } from "./offered-metrics";
import { visibleMetricIds } from "./access";
import { getMetrics } from "./workspace-data";
import type { Actor } from "./actor";
import type { OfferRecord } from "@ziffr/pack/workspace-export";

type Row = Record<string, unknown>;
const FAILED = "The Offers could not be read for the file. Try again in a moment.";

const UNSAFE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
/** A name that goes into a record: one line, no control or direction characters, at most `max` characters, or null. */
const fitsLabel = (s: unknown, max: number): string | null => {
  const text = String(s ?? "").replace(UNSAFE, " ").replace(/\s+/g, " ").trim();
  return text && [...text].length <= max ? text : null;
};
const instant = (v: unknown): string | null => {
  const t = new Date(String(v));
  return Number.isNaN(t.getTime()) ? null : t.toISOString().replace(/\.\d{3}Z$/, "Z");
};

/** What a made Offer calls its target: the name only while the target is in the source's Organisation, else neutral words
 * (a Workspace the Database never lets move today, but the file must not depend on that). Null: the name is unusable. Exported for tests. */
export function targetLabel(source: Row | undefined, target: Row | undefined): string | null {
  const same = Boolean(source && target && target.organisation_id !== null && target.organisation_id === source.organisation_id);
  return same ? fitsLabel(target?.name, 120) : "another Workspace";
}

/** The live made Offers that are served now, by the same rules the read uses (offered-metrics.ts): the target accepts Offers, is an
 * ordinary Workspace of the same Organisation, the Metric is not archived, and its maker still stands behind it. Fails closed:
 * what cannot be told is not served, so it is written as paused and never as live. */
async function servedNow(ws: string, rows: Map<string, Row>, live: Row[]): Promise<Set<Row>> {
  const ok = new Set<Row>();
  const src = rows.get(ws);
  if (!live.length || !src) return ok;
  const metrics = await getMetrics(ws);
  const seen = new Map<string, Promise<Set<number>>>();
  const sees = (person: string) => seen.get(person) ?? seen.set(person, visibleMetricIds(ws, person, metrics)).get(person)!;
  const members = await memberRoles(ws, live.map((o) => (o.created_by as string | null) ?? null));
  for (const o of live) {
    const target = rows.get(o.target_workspace_id as string);
    const m = metrics.find((x) => x.id === o.metric_id);
    if (!target || target.accepts_offers !== true || !isOrdinaryWorkspace(target) || !m || m.archived_at) continue;
    if (!offerHolds(ws, src, target, { workspace_id: ws, archived_at: null }) || !carriesInOffer(m)) continue;
    if (await standsBehind(m, (o.created_by as string | null) ?? null, members, sees)) ok.add(o);
  }
  return ok;
}

/** The Offer records of the Workspace for this person, newest first within made and received. `metrics` are the Metrics of the
 * file and `label` their labels; `everything` (the demo, whose people are made up) lists none. */
export async function offerRecords(actor: Actor, ws: string, everything: boolean, metrics: { id: number; name: string }[], label: Map<number, string>): Promise<OfferRecord[]> {
  if (everything || !(await offersAreOn())) return [];
  const out: OfferRecord[] = [];
  const names = new Map(metrics.map((m) => [m.id, m.name]));
  const made = await db().from("offers").select("metric_id, target_workspace_id, created_at, withdrawn_at, beyond_members, created_by").eq("source_workspace_id", ws).order("created_at", { ascending: false });
  const received = await db().from("offers").select("metric_id, source_workspace_id, created_at").eq("target_workspace_id", ws).is("withdrawn_at", null).order("created_at", { ascending: false });
  if (made.error || received.error) throw new Error(FAILED);
  const other = [...new Set([...(made.data ?? []).map((o) => o.target_workspace_id as string), ...(received.data ?? []).map((o) => o.source_workspace_id as string)])];
  const w = other.length ? await db().from("workspaces").select("id, name, organisation_id, accepts_offers, practice_for, trial_ends_at, hold_sending, kit_demo_data_at").in("id", [...other, ws]) : { data: [] as Row[], error: null };
  if (w.error) throw new Error(FAILED);
  const workspaceNames = new Map((w.data ?? []).map((r) => [r.id as string, r.name as string]));
  const rows = new Map((w.data ?? []).map((r) => [r.id as string, r as Row]));
  const live = (made.data ?? []).filter((o) => o.withdrawn_at === null);
  const servedMade = await servedNow(ws, rows, live);
  const archived = new Set<number>();
  const ids = [...new Set((made.data ?? []).map((o) => o.metric_id as number).filter((id) => label.has(id)))];
  if (ids.length) {
    const a = await db().from("metrics").select("id, archived_at").eq("workspace_id", ws).in("id", ids);
    if (a.error) throw new Error(FAILED);
    for (const r of a.data ?? []) if (r.archived_at) archived.add(r.id as number);
  }
  for (const o of made.data ?? []) {
    const metric = label.get(o.metric_id as number);
    const name = fitsLabel(names.get(o.metric_id as number), 120);
    // The target is named only while it is still in this Workspace's Organisation (the Offers screen names it only then);
    // after it left or was renamed elsewhere, its name is not for this Owner to carry away.
    const target = targetLabel(rows.get(ws), rows.get(o.target_workspace_id as string));
    const madeAt = instant(o.created_at);
    if (!metric || !name || !target || !madeAt) continue;
    const endedAt = o.withdrawn_at === null ? null : instant(o.withdrawn_at);
    if (o.withdrawn_at !== null && !endedAt) continue;
    out.push({ kind: "offer", direction: "made", metric, name, workspace: target, state: o.withdrawn_at !== null ? "ended" : archived.has(o.metric_id as number) || !servedMade.has(o) ? "paused" : "live", madeAt, ...(endedAt ? { endedAt } : { beyondMembers: o.beyond_members === true }) });
  }
  // Received: the name is all that is read, and only for what the read function serves to this person as a member now.
  const asked = [...new Set((received.data ?? []).map((o) => o.metric_id as number))].slice(0, 200);
  const served: Record<number, { name: string } | null> = asked.length ? await readOfferedMetrics(actor, asked, "member") : {};
  for (const o of received.data ?? []) {
    const name = fitsLabel(served[o.metric_id as number]?.name, 120);
    const source = fitsLabel(workspaceNames.get(o.source_workspace_id as string), 120);
    const madeAt = instant(o.created_at);
    if (!name || !source || !madeAt) continue;
    out.push({ kind: "offer", direction: "received", name, workspace: source, state: "live", madeAt });
  }
  return out;
}
