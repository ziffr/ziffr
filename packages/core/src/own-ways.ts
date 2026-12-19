// A person's own Delivery Preference (GLOSSARY: Delivery Preference): where they hear about each kind of message. One
// reader for every place that asks, so no screen or job keeps its own rule. A person's choice is account-wide by default
// (a row with no Workspace, in every Workspace they are in, existing and future); a row for one Workspace is an
// override there. Only the person's own rows are ever read here; the team default is the Workspace's (deliveries.ts).
import { db } from "./db";
import { choosable, type ConnectorId } from "./connectors/index";
import { DEMO_WORKSPACE_ID } from "./team";

/** One stored own choice, in its order. */
export type OwnRow = { kind: string; connector: ConnectorId; position: number };

const keep = (rows: { kind: unknown; connector: unknown; position?: unknown }[] | null, ws: string): OwnRow[] =>
  // A stored ticket system choice counts as not set (it never sent anything); the demo keeps its own examples.
  (rows ?? []).filter((r) => ws === DEMO_WORKSPACE_ID || choosable(r.connector)).map((r) => ({ kind: String(r.kind), connector: r.connector as ConnectorId, position: Number(r.position ?? 0) }));

/** The person's override for this Workspace and their account-wide choice, each in order, for the given kinds (all when none given). */
export async function ownRows(ws: string, personId: string, kinds?: readonly string[]): Promise<{ override: OwnRow[]; account: OwnRow[] }> {
  const one = (scope: "workspace" | "account") => {
    let q = db().from("delivery_preferences").select("kind, connector, position").eq("user_id", personId);
    q = scope === "workspace" ? q.eq("workspace_id", ws) : q.is("workspace_id", null);
    if (kinds) q = q.in("kind", [...kinds]);
    return q.order("position");
  };
  const [o, a] = await Promise.all([one("workspace"), one("account")]);
  return { override: keep(o.data, ws), account: keep(a.data, ws) };
}

/** The person's own effective choice per kind in this Workspace: their override for a kind, else their account-wide one;
 * nothing for a kind they have not chosen (the team default and the fallback are not theirs). */
export async function ownWays(ws: string, personId: string, kinds?: readonly string[]): Promise<OwnRow[]> {
  const { override, account } = await ownRows(ws, personId, kinds);
  const overridden = new Set(override.map((r) => r.kind));
  return [...override, ...account.filter((r) => !overridden.has(r.kind))];
}
