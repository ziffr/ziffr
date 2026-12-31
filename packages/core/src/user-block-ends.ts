// What blocking a User ends for good (spec 0066; GLOSSARY: Blocked User, View Link, Feed, Webhook, Access Key): what the
// person made or holds, in every Workspace they belong to. Blocking itself only stops the account; this revokes the
// things that could still be used without signing in as them, and unblocking does not bring them back. It is an
// Installation Admin's act (installation-users.ts calls it, after checking who asks), so it takes no Workspace Actor and
// writes one line per Workspace in that Workspace's Audit Log. It reuses the ways these things end elsewhere: a View
// Link is revoked (revoked_at), keys likewise (assistant connections are forgotten), a Webhook is switched off as an
// Owner would, Action links end as for an Away, Personal Webhooks go as with a member who leaves.
// Left alone, and why: Slack, Teams and Telegram links (they only name the person's chat account, and every reply
// through them is already refused for a Blocked User, so nothing of Ziffr can be reached by them); Feeds themselves and
// their Metrics (they belong to the Workspace, whose Owners decide); Webhooks of a Workspace that no person made.
import { endLinksOf } from "./action-links";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { endFeedProposals } from "./feed-proposal-end";
import { forgetFeedRunSecret } from "./feeds";
import { allRows, mustRead } from "./workspace-data";

/** What ended for one Workspace. */
type Ended = { viewLinks: number; feedKeys: number; accessKeys: number; webhooks: number; personalWebhooks: number; calendarLinks: number; spreadsheetLinks: number; spreadsheetKeys: number };
const NONE = (): Ended => ({ viewLinks: 0, feedKeys: 0, accessKeys: 0, webhooks: 0, personalWebhooks: 0, calendarLinks: 0, spreadsheetLinks: 0, spreadsheetKeys: 0 });
const FAILED = "Their account is blocked, but Ziffr could not end everything they made. Block them again to finish.";

/** Unwraps a result of the database: a failure is an error, never "nothing to end". */
function got<T>(r: { data: T[] | null; error: unknown }): T[] {
  if (r.error) throw new Error(FAILED);
  return r.data ?? [];
}

/**
 * Forgets the secret of every Feed run the person may have seen (spec 0149): all Feeds of the Workspaces where they are
 * Owner or Admin, who may download the automation without a key, and every Feed they ever made or made a key for, a
 * retired key included. Call once per block: a secret made afterwards is somebody else's.
 */
export async function forgetRunSecretsSeenBy(personId: string): Promise<void> {
  const id = String(personId ?? "").slice(0, 64);
  if (!id) return;
  type Row = { id: string; workspace_id: string };
  const rows = <T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) => allRows<T>((from, to) => mustRead(page(from, to), FAILED));
  const run = got(await db().from("memberships").select("workspace_id").eq("user_id", id).in("role", ["owner", "admin"])).map((m) => m.workspace_id as string);
  const [theirs, made, keyed] = await Promise.all([
    run.length ? rows<{ person_id: string; workspace_id: string }>((from, to) => db().from("feeds").select("person_id, workspace_id").in("workspace_id", run).order("person_id").range(from, to)) : [],
    rows<{ person_id: string; workspace_id: string }>((from, to) => db().from("feeds").select("person_id, workspace_id").eq("created_by", id).order("person_id").range(from, to)),
    rows<{ feed_id: string; workspace_id: string }>((from, to) => db().from("access_keys").select("feed_id, workspace_id").eq("created_by", id).not("feed_id", "is", null).order("id").range(from, to)),
  ]);
  const feeds = new Map([...[...theirs, ...made].map((f): Row => ({ id: f.person_id, workspace_id: f.workspace_id })), ...keyed.map((k): Row => ({ id: k.feed_id, workspace_id: k.workspace_id }))].map((f) => [f.id, f.workspace_id]));
  for (const [feedId, workspaceId] of feeds) await forgetFeedRunSecret(workspaceId, feedId);
}

/**
 * Ends what a person made or holds, in all their Workspaces, and says in each Workspace's Audit Log how many of each. Safe
 * to run again: what has ended is not counted twice. `personId` comes from the account a validated id names, never from
 * a browser. Returns how many things ended in all.
 */
export async function endWhatBlockedPersonMade(personId: string): Promise<number> {
  const id = String(personId ?? "").slice(0, 64);
  if (!id) return 0;
  const now = new Date().toISOString();
  const by = new Map<string, Ended>();
  const bump = (ws: unknown, k: keyof Ended) => { const e = by.get(String(ws)) ?? NONE(); e[k] += 1; by.set(String(ws), e); };

  for (const l of got(await db().from("view_links").update({ revoked_at: now }).eq("created_by", id).is("revoked_at", null).select("workspace_id"))) bump(l.workspace_id, "viewLinks");

  // Feeds they made stop accepting: every key of those Feeds, and every Feed Key they made for any Feed.
  const feeds = got(await db().from("feeds").select("person_id, workspace_id").eq("created_by", id));
  const feedKeys = [
    ...(feeds.length ? got(await db().from("access_keys").update({ revoked_at: now }).in("feed_id", feeds.map((f) => f.person_id as string)).is("revoked_at", null).select("workspace_id")) : []),
    ...got(await db().from("access_keys").update({ revoked_at: now }).eq("created_by", id).not("feed_id", "is", null).is("revoked_at", null).select("workspace_id")),
  ];
  for (const k of feedKeys) bump(k.workspace_id, "feedKeys");

  // Their own Access Keys and connected assistants.
  const keys = got(await db().from("access_keys").update({ revoked_at: now }).eq("created_by", id).is("feed_id", null).is("revoked_at", null).select("id, workspace_id, kind"));
  const assistants = keys.filter((k) => k.kind === "assistant").map((k) => k.id as number);
  if (assistants.length) got(await db().from("assistant_tokens").delete().in("access_key_id", assistants).select("access_key_id"));
  // Their connections (spec 0089): revoked, their tokens and codes forgotten.
  const connections = got(await db().from("assistant_connections").update({ revoked_at: now, default_workspace_id: null }).eq("person_id", id).is("revoked_at", null).select("id")).map((c) => c.id as string);
  if (connections.length) {
    got(await db().from("assistant_tokens").delete().in("connection_id", connections).select("connection_id"));
    got(await db().from("oauth_codes").delete().in("connection_id", connections).select("connection_id"));
  }
  for (const k of keys) bump(k.workspace_id, "accessKeys");

  // Webhooks a Workspace has that they made: switched off as an Owner would, their waiting messages dropped. A Workspace's
  // Owners may switch one on again, which is their decision. Their Personal Webhooks are theirs alone and go.
  const hooks = got(await db().from("webhooks").update({ disabled_at: now, disabled_reason: "owner", updated_at: now }).eq("created_by", id).is("owner_id", null).is("disabled_at", null).select("id, workspace_id"));
  for (const h of hooks) {
    bump(h.workspace_id, "webhooks");
    got(await db().from("webhook_sends").update({ state: "dropped", claimed_at: null }).eq("webhook_id", String(h.id)).in("state", ["queued", "retrying"]).select("webhook_id"));
  }
  for (const h of got(await db().from("webhooks").delete().eq("owner_id", id).select("workspace_id"))) bump(h.workspace_id, "personalWebhooks");

  for (const c of got(await db().from("calendar_links").delete().eq("person_id", id).select("workspace_id"))) bump(c.workspace_id, "calendarLinks");
  for (const l of got(await db().from("spreadsheet_links").delete().eq("person_id", id).select("workspace_id"))) bump(l.workspace_id, "spreadsheetLinks");
  // The keys that let a workflow hand their fetched spreadsheets over.
  const sources = got(await db().from("spreadsheet_sources").select("id").eq("person_id", id)).map((r) => r.id as number);
  if (sources.length) for (const k of got(await db().from("spreadsheet_keys").update({ revoked_at: now }).in("source_id", sources).is("revoked_at", null).select("workspace_id"))) bump(k.workspace_id, "spreadsheetKeys");
  await endFeedProposals({ personId: id }, "blocked");
  // Open links in messages from Ziffr, in every Workspace, as for an Away.
  await endLinksOf(id, "blocked");

  let total = 0;
  for (const [ws, e] of by) {
    total += Object.values(e).reduce((a, b) => a + b, 0);
    await recordAudit(ws, null, { kind: "member.blocked_ends", object: { type: "person", id }, details: { ...e } }, "Installation");
  }
  return total;
}
