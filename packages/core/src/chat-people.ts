// What a person is in a Workspace, and whose personal form link opens (GLOSSARY: Contact, Workspace, Connection). The
// chat Connections (Telegram, Teams, WhatsApp) all ask the same two questions before they link anyone, so they are asked
// in one place.
import { db } from "./db";
import { submissionForm } from "./page-data";

/** What a person is in a workspace (a Contact before a member), or null: only they can be linked or reached there. */
export async function belongs(workspaceId: string, personId: string): Promise<"contact" | "member" | null> {
  const [{ data: m }, { data: c }] = await Promise.all([
    db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle(),
    db().from("contacts").select("person_id").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle(),
  ]);
  return c ? "contact" : m ? "member" : null;
}

/** The Contact whose personal form link this is, while it works (stand-ins only while they are one), and their
 * workspace; null for anyone else. A form link opens without signing in and travels in emails, so it may do no more
 * for a chat than for values: a member connects signed in, on the Connections page, where their Approvals and
 * questions are theirs to receive. */
export async function formContact(formCode: string): Promise<{ workspaceId: string; personId: string } | null> {
  if (!(await submissionForm(formCode))) return null;
  const { data } = await db().from("tokens").select("workspace_id, submitter_id").eq("code", formCode).maybeSingle();
  if (!data) return null;
  const { data: c } = await db().from("contacts").select("person_id").eq("workspace_id", data.workspace_id).eq("person_id", data.submitter_id).maybeSingle();
  return c ? { workspaceId: data.workspace_id as string, personId: data.submitter_id as string } : null;
}

/** The name of a Workspace, for the words a chat is told. */
export async function workspaceNameOf(workspaceId: string): Promise<string> {
  const { data } = await db().from("workspaces").select("name").eq("id", workspaceId).maybeSingle();
  return String(data?.name ?? "Ziffr");
}
