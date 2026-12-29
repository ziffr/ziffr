// The outside Recipients who get one Metric through Release Lists, for the Metric page's "Who can see this" (GLOSSARY: Recipient,
// Release List, Release; ticket #2019). Read only; reading never needs the feature, like the rest of a list.
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { openRows } from "@ziffr/core/sealed-columns";
import { maySeeMetricAccess } from "@ziffr/core/sharing";
import { allRows, mustRead } from "@ziffr/core/workspace-data";
import { listAccess, mayRead, type RecipientRowState } from "./recipient-rules";

/** The Recipients of a Metric: those on the actor's own lists by address, and how many more are on other Owners' lists. */
export type MetricRecipients = { named: { email: string; list: string; current: boolean }[]; others: number };

const WORDS = "The Recipients could not be read.";

/** Who gets a Metric by a Release List, for its Metric Owner and the Workspace Owners who see it (Forbidden otherwise). An
 * address is shown only to the Owner of that list, the one person who may see it; anyone else learns only how many. */
export async function releaseRecipientsOfMetric(actor: Actor, metricId: number): Promise<MetricRecipients> {
  if (!(await maySeeMetricAccess(actor, metricId))) throw new Forbidden();
  const ws = actor.workspaceId;
  const [items, releases] = await Promise.all([
    allRows<{ list_id: string }>((from, to) => mustRead(db().from("release_list_items").select("list_id").eq("workspace_id", ws).eq("metric_id", metricId).order("list_id").range(from, to), WORDS)),
    allRows<{ list_id: string; published_at: string }>((from, to) => mustRead(db().from("releases").select("list_id, published_at").eq("workspace_id", ws).eq("metric_id", metricId).order("id").range(from, to), WORDS)),
  ]);
  const listIds = [...new Set([...items, ...releases].map((r) => r.list_id))];
  if (!listIds.length) return { named: [], others: 0 };
  const [lists, rows, me] = await Promise.all([
    db().from("release_lists").select("id, workspace_id, owner_id, name, ended_at").eq("workspace_id", ws).in("id", listIds),
    allRows<Record<string, unknown>>((from, to) => mustRead(db().from("release_list_recipients").select("id, list_id, email, exact_hash, status, activated_at, revoked_at, hidden_at").eq("workspace_id", ws).in("list_id", listIds).in("status", ["pending", "active", "revoked"]).order("id").range(from, to), WORDS)),
    db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", actor.personId).maybeSingle(),
  ]);
  if (lists.error || me.error) throw new Error(WORDS);
  const byList = new Map((lists.data ?? []).map((l) => [l.id as string, l as { id: string; owner_id: string | null; name: string; ended_at: string | null }]));

  // One address on one list may have several rows (invited again after a revocation): they are judged together.
  const grouped = new Map<string, Record<string, unknown>[]>();
  for (const r of rows) {
    const key = `${String(r.list_id)} ${String(r.exact_hash)}`;
    grouped.set(key, [...(grouped.get(key) ?? []), r]);
  }
  const reached: { row: Record<string, unknown>; list: { id: string; owner_id: string | null; name: string }; current: boolean }[] = [];
  for (const group of grouped.values()) {
    const list = byList.get(group[0].list_id as string);
    if (!list) continue;
    const access = listAccess(group.map((r): RecipientRowState => ({ status: r.status as RecipientRowState["status"], activatedAt: r.activated_at as string | null, revokedAt: r.revoked_at as string | null, hiddenAt: r.hidden_at as string | null })));
    const current = access.kind === "all" && !list.ended_at && items.some((i) => i.list_id === list.id);
    // A list the Metric left, an ended list and a revoked address still show what was released before.
    if (current || releases.some((r) => r.list_id === list.id && mayRead(access, r.published_at))) reached.push({ row: group[0], list, current });
  }

  const mine = (l: { owner_id: string | null }) => me.data?.role === "owner" && l.owner_id === actor.personId;
  const own = reached.filter((r) => mine(r.list));
  const [emails, names] = await Promise.all([
    openRows("release_list_recipients", ws, own.map((r) => r.row)),
    openRows("release_lists", ws, [...new Map(own.map((r) => [r.list.id, r.list as unknown as Record<string, unknown>])).values()]),
  ]);
  const listName = new Map(names.map((l) => [l.id as string, typeof l.name === "string" ? l.name : ""]));
  const named = own.map((r, i) => ({ email: typeof emails[i].email === "string" ? (emails[i].email as string) : "", list: listName.get(r.list.id) ?? "", current: r.current })).sort((a, b) => a.email.localeCompare(b.email) || a.list.localeCompare(b.list));
  // The actor's own addresses are not taken out: a number that dropped would confirm a guessed address on another Owner's list.
  const others = new Set(reached.filter((r) => !mine(r.list)).map((r) => r.row.exact_hash as string)).size;
  return { named, others };
}
