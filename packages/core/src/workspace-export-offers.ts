// The Offers in a Workspace Export (GLOSSARY: Offer, Offered Metric, Workspace Export; spec 0088 ticket 12): the Offers this
// Workspace makes and the ones made to it, as records of who offers what to whom, and never a value. A Metric offered to this
// Workspace is not one of its own Metrics: the file holds no number of it, and the import makes no Offer.
// Security: only what the exporting person sees. A made Offer is listed for a Metric that is in the file (so one the person sees);
// the other Workspace is named as the Offers screen names it to the same person. A received Offer is listed by Metric name only
// when the read function lets this person read that Metric as a member (a hidden or ended one is nowhere in the file), and
// the name is all that is taken from it. Nothing is listed while the Installation has Offers off.
import { db } from "./db";
import { offersAreOn } from "./accepts-offers";
import { readOfferedMetrics } from "./offered-metrics";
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

/** The Offer records of the Workspace for this person, newest first within made and received. `metrics` are the Metrics of the
 * file and `label` their labels; `everything` (the demo, whose people are made up) lists none. */
export async function offerRecords(actor: Actor, ws: string, everything: boolean, metrics: { id: number; name: string }[], label: Map<number, string>): Promise<OfferRecord[]> {
  if (everything || !(await offersAreOn())) return [];
  const out: OfferRecord[] = [];
  const names = new Map(metrics.map((m) => [m.id, m.name]));
  const made = await db().from("offers").select("metric_id, target_workspace_id, created_at, withdrawn_at, beyond_members").eq("source_workspace_id", ws).order("created_at", { ascending: false });
  const received = await db().from("offers").select("metric_id, source_workspace_id, created_at").eq("target_workspace_id", ws).is("withdrawn_at", null).order("created_at", { ascending: false });
  if (made.error || received.error) throw new Error(FAILED);
  const other = [...new Set([...(made.data ?? []).map((o) => o.target_workspace_id as string), ...(received.data ?? []).map((o) => o.source_workspace_id as string)])];
  const w = other.length ? await db().from("workspaces").select("id, name").in("id", other) : { data: [] as Row[], error: null };
  if (w.error) throw new Error(FAILED);
  const workspaceNames = new Map((w.data ?? []).map((r) => [r.id as string, r.name as string]));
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
    const target = fitsLabel(workspaceNames.get(o.target_workspace_id as string), 120);
    const madeAt = instant(o.created_at);
    if (!metric || !name || !target || !madeAt) continue;
    const endedAt = o.withdrawn_at === null ? null : instant(o.withdrawn_at);
    if (o.withdrawn_at !== null && !endedAt) continue;
    out.push({ kind: "offer", direction: "made", metric, name, workspace: target, state: o.withdrawn_at !== null ? "ended" : archived.has(o.metric_id as number) ? "paused" : "live", madeAt, ...(endedAt ? { endedAt } : { beyondMembers: o.beyond_members === true }) });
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
