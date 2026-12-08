// Which Away entries count in a Workspace (GLOSSARY: Away; specs 0046 and 0094), the one rule for filling in and for
// moving an Approval. Internal to the core: it checks no Actor; the callers have established the Workspace and people.
import { db } from "./db";

/** Who of these people is Away on a day in a way that counts in this Workspace, each with who set it. Away is global, so
 * only one the person set themselves, or an Owner or Admin of this Workspace set, counts. */
export async function awayAmong(ws: string, personIds: string[], day: string): Promise<Map<string, string>> {
  const { data, error } = await db().from("away").select("user_id, set_by").in("user_id", personIds).lte("starts", day).gte("ends", day);
  if (error) throw new Error("Ziffr could not read who is Away.", { cause: error });
  const rows = (data ?? []).flatMap((a) => (a.set_by ? [{ person: String(a.user_id), setBy: String(a.set_by) }] : []));
  const others = rows.filter((r) => r.setBy !== r.person).map((r) => r.setBy);
  const admins = new Set<string>();
  if (others.length) {
    const { data: found, error: unread } = await db().from("memberships").select("user_id").eq("workspace_id", ws).in("user_id", others).in("role", ["owner", "admin"]);
    if (unread) throw new Error("Ziffr could not read who is Away.", { cause: unread });
    for (const m of found ?? []) admins.add(String(m.user_id));
  }
  return new Map(rows.filter((r) => r.setBy === r.person || admins.has(r.setBy)).map((r) => [r.person, r.setBy]));
}
