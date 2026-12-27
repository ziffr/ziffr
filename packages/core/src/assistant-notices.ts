// The notice after an action an assistant did on a spoken yes (spec 0134, section 8; GLOSSARY: Assistant Proposal): the person is
// emailed at once, the Workspace's Owners too for an invitation or what goes outside. It cannot be switched off. Its link only opens the list in Ziffr:
// stopping or undoing takes a sign-in and a press. Visibility: only the person gets the names; Owners get the words without them.
import { db } from "./db";
import { linkTo } from "./deliveries";
import { brandedParts, headerSafe, mailOn, sendMail, type MailTransport } from "./mail";
import { unlinked, mailName } from "./mail-links";

/** One confirmed change, as its notice email tells it. */
export type ActionNotice = { /** The kind of Assistant Proposal. */ kind: string; rowId: string; personId: string; workspaceId: string; keyId: number; what: string; owners?: string; until: Date | null };

/** Where the list of what assistants did stands, in the app. */
export const ASSISTANT_ACTIONS_PATH = "/settings/assistants";

async function mail(workspaceId: string, to: string, subject: string, lines: string[], label: string, transport?: MailTransport, path = ASSISTANT_ACTIONS_PATH): Promise<boolean> {
  const action = { label, url: linkTo(path) };
  const words = lines.join("\n\n");
  try {
    await sendMail({ to, subject, text: `${words}\n\n${label}: ${action.url}`, action, ...(await brandedParts(workspaceId, { text: words, action })) }, workspaceId, transport);
    return true;
  } catch (e) {
    console.error(`Assistant Proposals: a notice could not be sent (${(e as { code?: string }).code ?? "error"}).`);
    return false;
  }
}

async function emailOf(personId: string): Promise<string | null> {
  const { data } = await db().from("profiles").select("email").eq("id", personId).maybeSingle();
  return (data?.email as string | null) ?? null;
}

// What the Owners' email is about, by the kind of Assistant Proposal.
const OWNERS_SUBJECT: Record<string, string> = {
  invitation: "An invitation was made through an assistant",
  figures_message: "Figures are being sent through an assistant",
  deck_mail: "A deck is being sent through an assistant",
};

/** Tells the person (and, where `owners` is given, the other Owners). Answers whether the person's own notice went out. */
export async function sendActionNotice(n: ActionNotice, transport?: MailTransport): Promise<boolean> {
  if (!(await mailOn())) return false;
  const { data: key } = await db().from("access_keys").select("name").eq("id", n.keyId).maybeSingle();
  const assistant = unlinked(headerSafe(String(key?.name ?? "your assistant"))).slice(0, 80);
  const when = n.until ? `It leaves at ${n.until.toISOString().slice(11, 16)} UTC. Until then you can stop it completely.` : "It is done. For 24 hours you can undo what can be undone.";
  const to = await emailOf(n.personId);
  const told = to ? await mail(n.workspaceId, to, "Your assistant did something after your yes", [`Through the assistant “${assistant}”, after a spoken yes: ${n.what}`, when, "If this was not you, open Ziffr and press “This was not me”."], "See it in Ziffr", transport) : false;
  if (n.owners) {
    const { data: owners } = await db().from("memberships").select("user_id").eq("workspace_id", n.workspaceId).eq("role", "owner").neq("user_id", n.personId);
    for (const o of owners ?? []) {
      const address = await emailOf(o.user_id as string);
      if (address) await mail(n.workspaceId, address, OWNERS_SUBJECT[n.kind] ?? "An assistant acted after a yes", [`${to ?? "A person of your Workspace"}, through an assistant: ${n.owners}`, "You are told because you are an Owner of this Workspace."], "Open Ziffr", transport);
    }
  }
  return told;
}

/** Tells the person that something held was not sent after all, and why. */
export async function sendNotSentNotice(personId: string, workspaceId: string, what: string, why: string, transport?: MailTransport): Promise<void> {
  if (!(await mailOn())) return;
  const to = await emailOf(personId);
  if (to) await mail(workspaceId, to, "Not sent: what your assistant prepared", [`This was not done: ${what}`, why], "See it in Ziffr", transport);
}

/** Tells the person that something their assistant prepared needs a look: it could not be taken back, or not all of it is known. */
export async function sendCheckNotice(personId: string, workspaceId: string, subject: string, lines: string[], transport?: MailTransport): Promise<void> {
  if (!(await mailOn())) return;
  const to = await emailOf(personId);
  if (to) await mail(workspaceId, to, subject, lines, "See it in Ziffr", transport);
}

/** Tells the creator of a program key that it made a Workspace: nobody was asked first, so this is how they learn of it. */
export async function sendProgramWorkspaceNotice(personId: string, workspaceId: string, keyName: string, quotedName: string, transport?: MailTransport): Promise<void> {
  if (!(await mailOn())) return;
  const to = await emailOf(personId);
  if (!to) return;
  const key = unlinked(headerSafe(keyName)).slice(0, 80);
  await mail(workspaceId, to, "Your program key created a Workspace", [
    `The key “${key}” created the Workspace ${mailName(quotedName, 90)}, with you as its Owner. The key does not reach it.`,
    `If you did not want it, switch to the Workspace ${mailName(quotedName, 90)}, then open Settings, then Workspace, and delete it. Revoke the key under Settings, Access Keys.`,
  ], "See your keys", transport, "/settings/keys");
}
