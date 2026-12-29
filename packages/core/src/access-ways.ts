// The ways a person has access to one Metric, dashboard or deck, as the sharer may know them (GLOSSARY: Share, Viewer,
// Editor, Group, Submitter, Guest, Member). Read-only and for the Share panel: "who has access, and where it comes from".
// The rules are the ones that decide what a person sees (visibility.ts `visibleMetricIdsFrom`: owner, Submitter, a Share
// on them or on a Group they are in, a dashboard or deck they own or that is shared with them); a Workspace Role grants nothing by itself.
import { cellsAmong, getItemShares } from "./hierarchy-access";
import { db } from "./db";
import { Forbidden, type Actor } from "./actor";
import { getGroups, getRawShares, peopleFor, tokenFacts, visibleDashboards, visibleDecks, type ObjectType } from "./access";
import { allRows, mustRead } from "./workspace-data";
import { canSee, maySeeMetricAccess } from "./sharing";
import { tokenValid } from "./tokens";
import { widgetMetricIds } from "./widget-metrics";
import { deckMetricIds, expandGroupShares } from "./visibility";
import type { ShareRole } from "./types";

/** One way a person has access. `on` names only dashboards and decks the person asking sees themselves; for one they cannot see
 * it says only that there is such a way (`hidden`), with no id and no name, so a person is never shown as having lost access. */
export type AccessWay =
  | { kind: "owner" }
  | { kind: "submitter"; standIn: boolean }
  /** Item Access on a Hierarchy cell: given on its item or one above it (spec 0131). */
  | { kind: "item" }
  | { kind: "direct"; role: ShareRole }
  | { kind: "group"; role: ShareRole; groupId: number; name: string; everyone: boolean }
  | { kind: "on"; type: "dashboard" | "deck"; id: number; name: string }
  | { kind: "on"; type: "dashboard" | "deck"; hidden: true };

/** What a person has in the end: the strongest of their ways ("submitter" when that is the only one). */
export type AccessLevel = "owner" | "editor" | "viewer" | "submitter";

/** One person's ways of access to the thing, strongest level first named. */
export type PersonAccess = { personId: string; level: AccessLevel; ways: AccessWay[] };

const STRICT = "What a person sees could not be read.";
const rank: Record<AccessLevel, number> = { owner: 3, editor: 2, viewer: 1, submitter: 0 };

/** The people who have access to a Metric, dashboard or deck, each with every way they have it, for the person who shares it.
 * Only what the actor may know: people as `peopleFor` shows them (a Guest sees only themselves), Groups of the Workspace, and
 * dashboards and decks the ACTOR sees (another one is only said to exist, `hidden`, never named or numbered). Any failed read throws:
 * a half-read answer would say a person has no access when they have. `only` limits the answer to those people
 * (the Share panel asks for one person after a change). Someone with no way at all is not in the list.
 * For a Metric, only its Metric Owner and the Workspace Owners get other people; anyone else who sees it gets their own ways. */
export async function accessWays(actor: Actor, type: ObjectType, id: number, only?: readonly string[]): Promise<PersonAccess[]> {
  if (type !== "metric" && type !== "dashboard" && type !== "deck") throw new Forbidden();
  if (!Number.isInteger(id) || !(await canSee(actor, type, id))) throw new Forbidden();
  const ws = actor.workspaceId;
  const table = type === "metric" ? "metrics" : type === "deck" ? "decks" : "dashboards";
  const { data: obj } = await db().from(table).select("owner_id").eq("workspace_id", ws).eq("id", id).maybeSingle();
  if (!obj) throw new Forbidden();
  // One read of each fact for everybody, never one per person.
  const [people, groups, raw, byItem, tokens] = await Promise.all([
    peopleFor(actor),
    getGroups(ws, true),
    getRawShares(ws, true),
    type === "metric" ? getItemShares(ws, true, { metricId: id }) : Promise.resolve([]),
    type === "metric" ? tokenFacts(ws, true) : Promise.resolve([]),
  ]);
  // Who has access to a Metric is for its Metric Owner and the Workspace Owners; anyone else who sees it gets their own ways at most.
  const all = type !== "metric" || (await maySeeMetricAccess(actor, id));
  const wanted = new Set(all ? (only ?? people.map((p) => p.id)) : (only ?? [actor.personId]).filter((p) => p === actor.personId));
  const out = new Map<string, AccessWay[]>(people.filter((p) => wanted.has(p.id)).map((p) => [p.id, []]));
  const add = (person: string, way: AccessWay) => out.get(person)?.push(way);

  add(obj.owner_id, { kind: "owner" });
  for (const s of raw) {
    if (s.object_type !== type || s.object_id !== id) continue;
    if (s.user_id) add(s.user_id, { kind: "direct", role: s.role });
    if (s.group_id) {
      const g = groups.find((x) => x.id === s.group_id);
      if (g) for (const u of g.members) add(u, { kind: "group", role: s.role, groupId: g.id, name: g.name, everyone: !!g.everyone });
    }
  }
  for (const s of expandGroupShares(ws, byItem, groups)) if (s.object_id === id) add(s.user_id, { kind: "item" });
  // A Token, a dashboard or a deck gives no sight of a Hierarchy cell (visibility.ts), so none of them is a way here.
  if (type === "metric" && !(await cellsAmong(ws, [id])).has(id)) {
    for (const t of tokens) if (t.metric_id === id && tokenValid(t, tokens)) add(t.submitter_id, { kind: "submitter", standIn: !!t.stands_in_for });
    // Dashboards and decks that show it and that the ACTOR sees: whoever owns them or has them shared sees the Metric through them (#2949).
    // Widgets and decks of every dashboard are read (paged, strictly) so a way through one the actor cannot see is still found; only the actor's own are named.
    // Cost: the filter by Metric is made here, not in SQL, because a Metric can be named in a widget's settings or a deck's document, not only in `metric_ids`;
    // a SQL pre-filter that missed one would drop a way (a person shown as having less access than they have). Rows are small and read in pages of 1,000.
    const [mineDash, mineDecks, widgetRows, deckRows, ownerDash, ownerDecks] = await Promise.all([
      visibleDashboards(ws, actor.personId, undefined, true), visibleDecks(ws, actor.personId, undefined, true),
      allRows<{ dashboard_id: number | null; metric_ids: number[]; settings: Parameters<typeof widgetMetricIds>[1] }>((from, to) => mustRead(db().from("widgets").select("dashboard_id, metric_ids, settings").eq("workspace_id", ws).not("dashboard_id", "is", null).order("id").range(from, to), STRICT)),
      allRows<{ id: number; document: unknown; made: unknown }>((from, to) => mustRead(db().from("decks").select("id, document, made").eq("workspace_id", ws).order("id").range(from, to), STRICT)),
      // Paged too: the plain read stops at 1,000 rows, and an owner past that would be left out.
      allRows<{ id: number; owner_id: string }>((from, to) => mustRead(db().from("dashboards").select("id, owner_id").eq("workspace_id", ws).order("id").range(from, to), STRICT)),
      allRows<{ id: number; owner_id: string }>((from, to) => mustRead(db().from("decks").select("id, owner_id").eq("workspace_id", ws).order("id").range(from, to), STRICT)),
    ]);
    const showing = {
      dashboard: new Set(widgetRows.filter((w) => widgetMetricIds(w.metric_ids, w.settings).includes(id)).map((w) => w.dashboard_id as number)),
      deck: new Set(deckRows.filter((d) => deckMetricIds(d.document, d.made).includes(id)).map((d) => d.id as number)),
    };
    const names = new Map<string, { type: "dashboard" | "deck"; id: number; name: string }>();
    for (const d of mineDash) if (showing.dashboard.has(d.id)) names.set(`dashboard:${d.id}`, { type: "dashboard", id: d.id, name: d.name });
    for (const d of mineDecks) if (showing.deck.has(d.id)) names.set(`deck:${d.id}`, { type: "deck", id: d.id, name: d.name });
    // The owner of a dashboard or deck sees what it shows, as the rules say (visibleMetricIdsFrom); named or hidden as for a Share.
    for (const [type, rows] of [["dashboard", ownerDash], ["deck", ownerDecks]] as const) {
      for (const o of rows) {
        if (!showing[type].has(o.id)) continue;
        const named = names.get(`${type}:${o.id}`);
        add(o.owner_id, named ? { kind: "on", ...named } : { kind: "on", type, hidden: true });
      }
    }
    for (const s of expandGroupShares(ws, raw, groups)) {
      const named = names.get(`${s.object_type}:${s.object_id}`);
      if (s.user_id && (s.object_type === "dashboard" || s.object_type === "deck") && showing[s.object_type].has(s.object_id)) add(s.user_id, named ? { kind: "on", ...named } : { kind: "on", type: s.object_type, hidden: true });
    }
  }
  const result: PersonAccess[] = [];
  for (const [personId, ways] of out) {
    if (!ways.length) continue;
    const seen = new Set<string>();
    const unique = ways.filter((w) => { const k = JSON.stringify(w); return seen.has(k) ? false : (seen.add(k), true); });
    const level = unique.reduce<AccessLevel>((best, w) => {
      const l: AccessLevel = w.kind === "owner" ? "owner" : w.kind === "submitter" ? "submitter" : w.kind === "on" || w.kind === "item" ? "viewer" : w.role;
      return rank[l] > rank[best] ? l : best;
    }, "submitter");
    result.push({ personId, level, ways: unique });
  }
  return result.sort((a, b) => rank[b.level] - rank[a.level]);
}
