// The line "Add my numbers" under an email Prompt for a number that came from a paste (spec 0146; GLOSSARY: Prompt):
// a plain link to the Paste values page, which asks for sign-in, so it carries nothing secret and grants nothing. It
// names the number's Workspace, so a dropped file does not land in whichever one was open last; the page checks membership.
import { db } from "../db";

/** The words with the line under them, as the last line so that the email's button leads there. Only for a member:
 * someone without a sign-in could not open the page. */
export async function withAddMyNumbers(body: string, workspaceId: string, personId: string): Promise<string> {
  const site = (process.env.ZIFFR_SITE_URL ?? "").replace(/\/+$/, "");
  if (!site) return body;
  const { data } = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
  return data ? `${body}\n\nAdd my numbers: ${site}/paste-values?w=${encodeURIComponent(workspaceId)}` : body;
}
