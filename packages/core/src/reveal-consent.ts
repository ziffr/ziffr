// Who would newly see a Metric when it is put on a Dashboard or Deck, and the consent the person who puts it there gives
// first (GLOSSARY: Dashboard, Deck, Share, Guest; #2949). A dashboard's or deck's owner sees every Metric on it, and so does
// everyone it is shared with, so adding a Metric can show it to people who could not see it before. The core decides; the
// browser only asks. Read-only apart from the refusal; the people it names are ids, turned to names for the editor by `revealAsk`.
import { Refused, type Actor } from "./actor";
import { getGroups, getRawShares, peopleFor, visibilityOfMany } from "./access";
import { peopleIn } from "./submissions";
import { db } from "./db";
import { expandGroupShares } from "./visibility";
import { getMetrics } from "./workspace-data";
import { widgetMetricIds } from "./widget-metrics";
import { deckMetricIds } from "./visibility";

/** What may carry a consent: a Dashboard or a Deck. */
export type RevealTarget = { type: "dashboard" | "deck"; id: number };

/** Refused because adding the Metrics would show them to people who cannot see them yet and the caller did not pass `confirmReveal`.
 * The message carries the count only; `people` (ids) is for the core's own caller, which names those the editor may see. */
export class RevealNeedsConfirm extends Refused {
  constructor(readonly people: readonly string[], readonly ownerId: string, readonly metricCount: number) {
    super(`${people.length} ${people.length === 1 ? "person" : "people"} would also see ${metricCount === 1 ? "this Metric" : "these Metrics"} through this dashboard or deck. Ask the person to confirm, then repeat the request with confirmReveal: true.`);
    this.name = "RevealNeedsConfirm";
  }
}

/** The people (never the actor) who see the Dashboard or Deck, by owning it or a Share, and do not yet see one of these Metrics
 * of this Workspace. Offered Metrics of another Workspace are not among them: their own rules decide (Offers). */
export async function newViewers(actor: Pick<Actor, "workspaceId" | "personId">, target: RevealTarget, metricIds: readonly number[]): Promise<{ ownerId: string; people: string[] }> {
  const ws = actor.workspaceId;
  const { data: obj } = await db().from(target.type === "deck" ? "decks" : "dashboards").select("owner_id").eq("workspace_id", ws).eq("id", target.id).maybeSingle();
  if (!obj) return { ownerId: "", people: [] };
  const metrics = await getMetrics(ws);
  const own = new Set(metrics.map((m) => m.id));
  const shown = [...new Set(metricIds.filter((id) => own.has(id)))];
  if (!shown.length) return { ownerId: obj.owner_id, people: [] };
  const [raw, groups] = await Promise.all([getRawShares(ws), getGroups(ws)]);
  const audience = new Set<string>([obj.owner_id]);
  for (const s of expandGroupShares(ws, raw, groups)) if (s.object_type === target.type && s.object_id === target.id && s.user_id) audience.add(s.user_id);
  audience.delete(actor.personId);
  if (!audience.size) return { ownerId: obj.owner_id, people: [] };
  const sight = await visibilityOfMany(ws, metrics);
  return { ownerId: obj.owner_id, people: [...audience].filter((p) => { const sees = sight(p).metrics; return shown.some((id) => !sees.has(id)); }) };
}

/** The one gate: refuses unless `confirmReveal` is true (and, when `expectedCount` is given, no more people than that would now see it) when someone would newly see one of the Metrics through the target. With nobody
 * newly seeing, nothing extra is asked. Does not widen who may put a Metric there: the caller has checked the edit right and that the actor sees it. */
export async function assertRevealConfirmed(actor: Pick<Actor, "workspaceId" | "personId">, target: RevealTarget, metricIds: readonly number[], confirmReveal: boolean | undefined, expectedCount?: number): Promise<void> {
  // A plain `confirmReveal: true` (API, MCP) stands for whatever there is. The web passes the count its person was shown:
  // when more people would see it now, that yes is stale and the question is asked again with the new count.
  if (confirmReveal === true && expectedCount === undefined) return;
  const { ownerId, people } = await newViewers(actor, target, metricIds);
  if (confirmReveal === true ? people.length > (expectedCount as number) : people.length) throw new RevealNeedsConfirm(people, ownerId, new Set(metricIds).size);
}

/** What the person is told before they confirm. Names only of people the editor may see in the Workspace (peopleFor): a Guest editor gets a count alone. */
export type RevealAsk = { count: number; names: string[]; owner: string | null; guests: number; metrics: number };

/** Turns the refusal into what the editor's screen shows: the count, the names the actor may already see (at most 5), the owner when they may see that name, and how many are Guests. */
export async function revealAsk(actor: Pick<Actor, "workspaceId" | "personId" | "role">, e: RevealNeedsConfirm): Promise<RevealAsk> {
  const all = await peopleIn(actor.workspaceId);
  const visible = new Map((await peopleFor(actor, all)).map((p) => [p.id, p.name]));
  // The Workspace role (not the job title of the profile) says who is a Guest.
  const role = new Map(((await db().from("memberships").select("user_id, role").eq("workspace_id", actor.workspaceId)).data ?? []).map((m) => [m.user_id as string, m.role as string]));
  return {
    count: e.people.length,
    names: e.people.filter((p) => p !== e.ownerId && visible.has(p)).slice(0, 5).map((p) => visible.get(p)!),
    owner: e.people.includes(e.ownerId) ? (visible.get(e.ownerId) ?? null) : null,
    guests: e.people.filter((p) => role.get(p) === "guest").length,
    metrics: e.metricCount,
  };
}

/** The Metrics of this Workspace that are on these dashboards or decks and `person` cannot see (`alsoSees`: Metrics they are about to get, so
 * they count as seen; `excludeTargets`: their sight leaves the targets themselves out, for a check after they own them; `blankBoards`: boards whose contents give nobody sight, for everyone), by `type:id`. An owner sees every Metric on their dashboard or deck, so handing it to `person` would show them these
 * (#2949). Ids stay inside the core: callers say counts, never names. */
export async function unseenOnObjects(ws: string, person: string, objects: readonly RevealTarget[], alsoSees: ReadonlySet<number> = new Set(), excludeTargets = false, blankBoards?: { dashboards: ReadonlySet<number>; decks: ReadonlySet<number> }): Promise<Map<string, Set<number>>> {
  const out = new Map<string, Set<number>>();
  if (!objects.length) return out;
  const dashIds = objects.filter((o) => o.type === "dashboard").map((o) => o.id);
  const deckIds = objects.filter((o) => o.type === "deck").map((o) => o.id);
  const [widgets, decks, metrics] = await Promise.all([
    dashIds.length ? db().from("widgets").select("dashboard_id, metric_ids, settings").eq("workspace_id", ws).in("dashboard_id", dashIds) : Promise.resolve({ data: [], error: null }),
    deckIds.length ? db().from("decks").select("id, document, made").eq("workspace_id", ws).in("id", deckIds) : Promise.resolve({ data: [], error: null }),
    getMetrics(ws),
  ]);
  // A failed read must refuse, never read as "nothing on it".
  if (widgets.error || decks.error) throw new Refused("Ziffr could not check which Metrics it shows. Try again.");
  const on = new Map<string, Set<number>>();
  const add = (key: string, ids: readonly number[]) => { const set = on.get(key) ?? new Set<number>(); for (const i of ids) set.add(i); on.set(key, set); };
  for (const w of (widgets.data ?? []) as { dashboard_id: number; metric_ids: number[]; settings: Parameters<typeof widgetMetricIds>[1] }[]) add(`dashboard:${w.dashboard_id}`, widgetMetricIds(w.metric_ids, w.settings));
  for (const d of (decks.data ?? []) as { id: number; document: unknown; made: unknown }[]) add(`deck:${d.id}`, deckMetricIds(d.document, d.made));
  const own = new Set(metrics.map((m) => m.id));
  // `excludeTargets`: after a hand-over the person owns the targets and would see everything on them; their sight then comes from the rest.
  const leaveOut = excludeTargets ? { dashboards: new Set(dashIds), decks: new Set(deckIds) } : undefined;
  const sees = (await visibilityOfMany(ws, metrics, undefined, leaveOut, blankBoards))(person).metrics;
  for (const o of objects) {
    const n = new Set([...(on.get(`${o.type}:${o.id}`) ?? [])].filter((id) => own.has(id) && !sees.has(id) && !alsoSees.has(id)));
    if (n.size) out.set(`${o.type}:${o.id}`, n);
  }
  return out;
}

/** What a hand-over says when the new owner would see Metrics they cannot see yet; no Metric is named. */
export const handoverReveals = (toName: string) => `It shows Metrics ${toName} cannot see. Share those first.`;
