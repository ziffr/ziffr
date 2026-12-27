// Deleting an account together with the Workspaces only that person owns (issue #2946; GLOSSARY: Deleted person,
// Installation Admin). It is the same request as the account's own (account-deletion.ts, account_deletions) with
// mode 'account_and_workspaces': seven days, the person told, Keep my account cancels. This file holds what is new: the
// split of the person's Workspaces, the facts the confirmation page shows (counts only), the notice every other person of a
// closing Workspace gets at once, and what the app shows them meanwhile.
// Security: an Installation Admin sees counts, never a name of a Metric, a value or a note; the mail names only the
// Workspace to people who belong to it and never the reason or the person; nothing here changes billing.
import { mailName } from "./mail-links";
import { practiceWorkspaceIdOf } from "./practice-workspace";
import { ziffrEmailHtml } from "./branded-email";
import { db } from "./db";
import { mailOn, sendMail, type MailTransport } from "./mail";
import { ServerFault } from "./server-fault";
import { settingsInEffect } from "./settings-in-effect";
import { LAST_PAID_WORKSPACE, whyWorkspaceStays } from "./workspace-deletion-request";

const FAILED = "That did not work. Try again.";

/** The two choices of an Installation Admin (GLOSSARY: Deleted person). */
export type DeletionMode = "account_only" | "account_and_workspaces";

/** One Workspace in the split. */
export type OwnedWorkspace = { workspaceId: string; name: string };

/**
 * The Workspaces a person owns: those only they own go with the account, those with another Owner are only left.
 * `blockedCoOwned` are the co-owned ones whose every other Owner is blocked (account or Organisation Block): they are
 * never deleted and cannot be left to a blocked Owner either, so the deletion is refused until someone unblocks them.
 */
export async function splitOwned(personId: string): Promise<{ sole: OwnedWorkspace[]; coOwned: OwnedWorkspace[]; blockedCoOwned: OwnedWorkspace[] }> {
  const { data: mine, error } = await db().from("memberships").select("workspace_id, workspaces(name)").eq("user_id", personId).eq("role", "owner");
  if (error) throw new ServerFault(FAILED);
  // The person's own Practice Workspace is deleted with the account by its own step, never as an owned Workspace.
  const practice = await practiceWorkspaceIdOf(personId);
  const owned = (mine ?? []).filter((m) => m.workspace_id !== practice);
  const ids = owned.map((m) => m.workspace_id as string);
  const others = new Set<string>();
  const unblocked = new Set<string>();
  if (ids.length) {
    const { data, error: e2 } = await db().from("memberships").select("workspace_id, user_id").in("workspace_id", ids).eq("role", "owner").neq("user_id", personId);
    if (e2) throw new ServerFault(FAILED);
    for (const o of data ?? []) {
      others.add(o.workspace_id as string);
      // A failed read refuses (fail closed): never guess that an Owner is not blocked.
      const { data: blocked, error: e3 } = await db().rpc("person_blocked_in", { p_person: o.user_id as string, p_workspace: o.workspace_id as string });
      if (e3) throw new ServerFault(FAILED);
      if (blocked !== true) unblocked.add(o.workspace_id as string);
    }
  }
  const rows = owned.map((m) => {
    const w = m.workspaces as unknown as { name: string } | { name: string }[] | null;
    return { workspaceId: m.workspace_id as string, name: (Array.isArray(w) ? w[0]?.name : w?.name) ?? "A Workspace" };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return {
    sole: rows.filter((r) => !others.has(r.workspaceId)),
    coOwned: rows.filter((r) => others.has(r.workspaceId)),
    blockedCoOwned: rows.filter((r) => others.has(r.workspaceId) && !unblocked.has(r.workspaceId)),
  };
}

/** The refusal for Workspaces whose only other Owners are blocked, or null when there are none. */
export function whyBlockedCoOwned(workspaces: OwnedWorkspace[]): string | null {
  if (!workspaces.length) return null;
  return `These Workspaces have another Owner who is blocked: unblock them or make someone else Owner first: ${workspaces.map((w) => `"${w.name}"`).join(", ")}.`;
}

/** What the confirmation page says about one Workspace that would be deleted: counts only. */
export type WorkspaceFacts = { workspaceId: string; name: string; metrics: number; dashboards: number; decks: number; people: { owner: number; admin: number; member: number; guest: number }; sharedOutside: { viewLinks: number; feeds: number; webhooks: number } };

async function count(table: string, workspaceId: string, narrow?: (q: any) => any): Promise<number> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const q = db().from(table).select("workspace_id", { count: "exact", head: true }).eq("workspace_id", workspaceId);
  const { count: n, error } = await (narrow ? narrow(q) : q);
  if (error) throw new ServerFault(FAILED);
  return n ?? 0;
}

/** The counts for the Workspaces in `workspaces`. Never a Metric's name, a value or a note. */
export async function workspaceFacts(workspaces: OwnedWorkspace[]): Promise<WorkspaceFacts[]> {
  const out: WorkspaceFacts[] = [];
  for (const w of workspaces) {
    const { data: roles, error } = await db().from("memberships").select("role").eq("workspace_id", w.workspaceId);
    if (error) throw new ServerFault(FAILED);
    const people = { owner: 0, admin: 0, member: 0, guest: 0 };
    for (const r of roles ?? []) if (r.role in people) people[r.role as keyof typeof people]++;
    out.push({
      ...w, people,
      metrics: await count("metrics", w.workspaceId), dashboards: await count("dashboards", w.workspaceId), decks: await count("decks", w.workspaceId),
      sharedOutside: {
        viewLinks: await count("view_links", w.workspaceId, (q) => q.is("revoked_at", null)),
        feeds: await count("feeds", w.workspaceId, (q) => q.is("deleted_at", null)),
        webhooks: await count("webhooks", w.workspaceId),
      },
    });
  }
  return out;
}

/** The sentence that refuses when one of the Workspaces cannot go (a paid plan, the demo, a Practice or Showcase Workspace), or null. */
export async function whyWorkspacesStay(workspaces: OwnedWorkspace[]): Promise<string | null> {
  for (const w of workspaces) {
    const why = await whyWorkspaceStays(w.workspaceId);
    if (why) return `"${w.name}": ${why}`;
  }
  // Then all of them as ONE set: deleting them one after the other must not end with the last Workspace of a running plan refused.
  if (workspaces.length > 1) {
    const { data, error } = await db().rpc("workspaces_hold_paid_plan", { p_workspaces: workspaces.map((w) => w.workspaceId) });
    if (error) throw new ServerFault(FAILED);
    const held = new Set((data as string[] | null) ?? []);
    const names = workspaces.filter((w) => held.has(w.workspaceId)).map((w) => `"${w.name}"`);
    if (names.length) return `${names.join(", ")}: Together ${names.length > 1 ? "these Workspaces are" : "this Workspace is"} the last Workspace of a running plan. ${LAST_PAID_WORKSPACE.split(". ").slice(1).join(". ")}`;
  }
  return null;
}

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso));

/** Everyone else in the Workspaces (Owners, Admins, Members, Guests), with the Workspace names that concern them. */
async function othersOf(personId: string, workspaces: OwnedWorkspace[]): Promise<Map<string, { address: string; names: string[] }>> {
  const byAddress = new Map<string, { address: string; names: string[] }>();
  if (!workspaces.length) return byAddress;
  const { data, error } = await db().from("memberships").select("workspace_id, user_id").in("workspace_id", workspaces.map((w) => w.workspaceId)).neq("user_id", personId);
  if (error) throw new ServerFault(FAILED);
  const ids = [...new Set((data ?? []).map((m) => m.user_id as string))];
  if (!ids.length) return byAddress;
  const { data: people, error: e2 } = await db().from("profiles").select("id, email").in("id", ids);
  if (e2) throw new ServerFault(FAILED);
  const email = new Map((people ?? []).map((p) => [p.id as string, p.email as string | null]));
  const name = new Map(workspaces.map((w) => [w.workspaceId, w.name]));
  for (const m of data ?? []) {
    const address = email.get(m.user_id as string);
    if (!address) continue;
    const e = byAddress.get(m.user_id as string) ?? { address, names: [] };
    e.names.push(name.get(m.workspace_id as string) ?? "A Workspace");
    byAddress.set(m.user_id as string, e);
  }
  return byAddress;
}

/** Tells everyone else in the closing Workspaces, at once: when it goes, that they can download what they own, and (when
 * `cancelled`) that nothing was deleted. A plain email, never the reason, the person or any content. Returns how many could
 * not be told (a failed mail never stops the request). */
export async function tellOthers(personId: string, workspaces: OwnedWorkspace[], when: { runAt: string } | { cancelled: true; deletedSoFar?: boolean }, transport?: MailTransport): Promise<number> {
  if (!(await mailOn().catch(() => false))) return 0;
  const site = String((await settingsInEffect()).ZIFFR_SITE_URL ?? "").replace(/\/+$/, "");
  let failed = 0;
  for (const { address, names } of (await othersOf(personId, workspaces)).values()) {
    const list = names.map((n) => `"${mailName(n)}"`).join(", ");
    const text = "cancelled" in when && when.deletedSoFar
      ? `The Workspace${names.length > 1 ? "s" : ""} ${list} ${names.length > 1 ? "were" : "was"} not deleted and ${names.length > 1 ? "stay" : "stays"}. You do not need to do anything.`
      : "cancelled" in when
      ? `The Workspace${names.length > 1 ? "s" : ""} ${list} will not be deleted after all. Nothing was deleted and you do not need to do anything.`
      : [
        `The Workspace${names.length > 1 ? "s" : ""} ${list} will be deleted on ${day(when.runAt)}, because the account of ${names.length > 1 ? "their" : "its"} only Owner is being deleted. Until then ${names.length > 1 ? "they take" : "it takes"} no new content.`,
        `You can download what you own here until then: ${site}/my-data/owned`,
        "Your own Ziffr account stays. If you want to keep the Workspace, ask its Owner or your Ziffr administrator before that day.",
      ].join("\n\n");
    const html = ziffrEmailHtml({ text, preheader: text.slice(0, 120), sentBy: "Sent by Ziffr because you belong to this Workspace." });
    try {
      await sendMail({ to: address, subject: "cancelled" in when ? "Your Ziffr Workspace stays" : "Your Ziffr Workspace will be deleted", text, html }, null, transport);
    } catch {
      failed++;
      console.error("Workspace closing: a person could not be told"); // never the error text: it may hold the address
    }
  }
  return failed;
}

/** The Workspaces that wait to be deleted with someone's account and that this person belongs to (not as the one leaving):
 * the day and the name, for the notice every page shows and the download page. Read from the request row itself. */
export async function closingWorkspacesOf(personId: string): Promise<{ workspaceId: string; name: string; runAt: string }[]> {
  const { data: mine, error } = await db().from("memberships").select("workspace_id, workspaces(name)").eq("user_id", personId);
  if (error) throw new ServerFault(FAILED);
  const ids = (mine ?? []).map((m) => m.workspace_id as string);
  if (!ids.length) return [];
  const { data: waiting, error: e2 } = await db().from("account_deletions").select("plan_workspace_ids, run_at").eq("mode", "account_and_workspaces").not("confirmed_at", "is", null).overlaps("plan_workspace_ids", ids);
  if (e2) throw new ServerFault(FAILED);
  const out: { workspaceId: string; name: string; runAt: string }[] = [];
  for (const m of mine ?? []) {
    const hit = (waiting ?? []).find((w) => (w.plan_workspace_ids as string[]).includes(m.workspace_id as string));
    if (!hit) continue;
    const w = m.workspaces as unknown as { name: string } | { name: string }[] | null;
    out.push({ workspaceId: m.workspace_id as string, name: (Array.isArray(w) ? w[0]?.name : w?.name) ?? "A Workspace", runAt: hit.run_at as string });
  }
  return out;
}

/** The plan stored with a person's waiting request (read before the request is cleared, so the others can be told). */
export async function storedPlan(personId: string): Promise<OwnedWorkspace[]> {
  const { data, error } = await db().from("account_deletions").select("mode, plan_workspace_ids").eq("person_id", personId).not("confirmed_at", "is", null).maybeSingle();
  if (error) throw new ServerFault(FAILED);
  if (!data || data.mode !== "account_and_workspaces") return [];
  const ids = data.plan_workspace_ids as string[];
  if (!ids.length) return [];
  const { data: ws, error: e2 } = await db().from("workspaces").select("id, name").in("id", ids);
  if (e2) throw new ServerFault(FAILED);
  return (ws ?? []).map((w) => ({ workspaceId: w.id as string, name: w.name as string }));
}
