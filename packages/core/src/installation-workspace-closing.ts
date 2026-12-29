// Closing and reopening a Workspace (GLOSSARY: Closed Workspace, Installation Admin; spec 0066 follow-up): for an
// Installation Admin, who stops a Workspace without deleting it. Nothing it holds is read or changed here, only the
// one fact that it is closed and whom its members are told to ask. See workspace-closed.ts for what closed means.
import { Forbidden } from "./actor";
import { actingAdmin, type InstallationActor } from "./installation-admins";
import { db } from "./db";
import type { MailTransport } from "./mail";
import { mailWorkspaceClosed, mailWorkspaceReopened } from "./workspace-closing-mail";
import { ADMIN_ACTIONS_PER_HOUR } from "./installation-users";
import { DEMO_WORKSPACE_ID } from "./team";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The longest "ask whom" the Installation Admin writes. */
export const CLOSED_CONTACT_MAX = 120;

/** The words for each way the database refuses. */
const REFUSED: Record<string, string> = {
  limit: `At most ${ADMIN_ACTIONS_PER_HOUR} such actions an hour. Try again later.`,
  gone: "There is no such Workspace.",
  contact: `Write whom its members should ask, in up to ${CLOSED_CONTACT_MAX} characters.`,
};

/** A contact as it is stored: text, control characters turned to spaces, trimmed. Plain text: it is only ever shown as text. */
function contactOf(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim() : "";
}

async function change(actor: InstallationActor, workspaceId: unknown, args: { op: "close"; contact: unknown } | { op: "reopen" }): Promise<void> {
  const me = await actingAdmin(actor, { fresh: true });
  if (typeof workspaceId !== "string" || !UUID.test(workspaceId) || workspaceId === DEMO_WORKSPACE_ID) throw new Forbidden();
  const base = { p_actor: actor.personId, p_actor_on_server: me.onServer, p_actor_name: me.name, p_workspace: workspaceId, p_limit: ADMIN_ACTIONS_PER_HOUR };
  // Decided and done in one database step under a lock: it checks again that the actor still is an Installation Admin.
  const { data, error } = args.op === "close"
    ? await db().rpc("installation_close_workspace", { ...base, p_contact: contactOf(args.contact) })
    : await db().rpc("installation_reopen_workspace", base);
  if (error) throw new Error("That did not work. Try again.");
  if (data === "forbidden") throw new Forbidden("Only Installation Admins may do this.");
  if (data === "unchanged") throw new Error(args.op === "close" ? "This Workspace is closed already." : "This Workspace is not closed.");
  if (data !== "ok") throw new Error(REFUSED[String(data)] ?? "That did not work. Try again.");
}

/** Closes a Workspace: nobody signs in to it and nothing acts for it, its data stays. `contact` is whom its members are
 * told to ask; its Owners get an email. Never the demo or a Practice Workspace. */
export async function closeWorkspace(actor: InstallationActor, workspaceId: unknown, contact: unknown, transport?: MailTransport): Promise<void> {
  await change(actor, workspaceId, { op: "close", contact });
  await mailWorkspaceClosed(workspaceId as string, transport);
}

/** Opens a closed Workspace again: access, links, mail, Feeds and Webhooks work as before; its Owners get an email. */
export async function reopenWorkspace(actor: InstallationActor, workspaceId: unknown, transport?: MailTransport): Promise<void> {
  await change(actor, workspaceId, { op: "reopen" });
  await mailWorkspaceReopened(workspaceId as string, transport);
}

/** The Workspaces among these ids that an Installation Admin closed, with whom their members are told to ask: a fact the list adds to each row. */
export async function closedByAdmin(ids: string[]): Promise<Map<string, string | null>> {
  if (!ids.length) return new Map();
  const { data, error } = await db().from("workspaces").select("id, closed_contact").in("id", ids).not("closed_by_admin_at", "is", null);
  if (error) throw new Error("The Workspaces could not be read.");
  return new Map((data ?? []).map((w) => [w.id as string, (w.closed_contact as string | null) ?? null]));
}
