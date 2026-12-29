// The emails to the Owners of a Closed Workspace (GLOSSARY: Closed Workspace, Installation Admin; spec 0084 decision 4):
// one when it is closed and one when it is opened again. Each goes to the Owner's own address and says only the
// Workspace's name, whom to ask and where to download; nothing the Workspace holds. Sent directly, not as a Delivery,
// which a closed Workspace holds back. Sending never fails or undoes the closing.
// Security: the name is an Owner's words in a system email, so it goes through mailName and can never be a link; the
// contact only has "://" broken, so an email address in it stays readable.
import { ziffrEmailHtml } from "./branded-email";
import { db } from "./db";
import { mailOn, sendMail, type MailTransport } from "./mail";
import { mailName, unlinked } from "./mail-links";
import { settingsInEffect } from "./settings-in-effect";
import { personBlocked, personBlockedIn } from "./user-block";

async function mailOwners(workspaceId: string, make: (name: string, contact: string, site: string) => { subject: string; paragraphs: string[]; button: { label: string; url: string } }, transport?: MailTransport): Promise<number> {
  let sent = 0;
  try {
    if (!(await mailOn())) return 0;
    const [{ data: ws, error }, { data: owners, error: unread }] = await Promise.all([
      db().from("workspaces").select("name, closed_contact").eq("id", workspaceId).maybeSingle(),
      db().from("memberships").select("user_id, profiles!inner(email)").eq("workspace_id", workspaceId).eq("role", "owner"),
    ]);
    if (error || unread || !ws) throw new Error("unread");
    const site = String((await settingsInEffect()).ZIFFR_SITE_URL ?? "").replace(/\/+$/, "");
    const { subject, paragraphs, button } = make(mailName(ws.name as string), unlinked((ws.closed_contact as string | null) ?? "the Installation Admin"), site);
    const text = [...paragraphs, `<${button.url}>`].join("\n\n");
    for (const o of owners ?? []) {
      const to = (o.profiles as unknown as { email: string | null }).email;
      if (!to) continue;
      try {
        // A blocked or paused Owner is told nothing, as with every Delivery; an unreadable block counts as blocked.
        if ((await personBlocked(o.user_id as string)) || (await personBlockedIn(o.user_id as string, workspaceId))) continue;
        await sendMail({ to, subject, text, html: ziffrEmailHtml({ text, action: button, preheader: paragraphs[0].slice(0, 120), sentBy: "Sent by Ziffr because you own this Workspace." }), action: button }, null, transport);
        sent++;
      } catch {
        console.error("Closed Workspace: an Owner's email was not sent"); // never the error text: it may hold the address
      }
    }
  } catch {
    console.error("Closed Workspace: the Owners could not be told");
  }
  return sent;
}

/** Tells the Owners their Workspace was closed, whom to ask and where to download it. Returns how many emails went. */
export async function mailWorkspaceClosed(workspaceId: string, transport?: MailTransport): Promise<number> {
  return mailOwners(workspaceId, (name, contact, site) => ({
    subject: "Your Ziffr Workspace is closed",
    paragraphs: [
      `Hello, your Workspace "${name}" has been closed by the people who run this Ziffr. For now nobody can open it, and nothing is sent or received for it.`,
      `Nothing has been deleted. If you have questions, please ask ${contact}.`,
      "If you would like a copy of your data, you can still sign in and download it here.",
    ],
    button: { label: "Download your data", url: `${site}/closed` },
  }), transport);
}

/** Tells the Owners their Workspace is open again. Returns how many emails went. */
export async function mailWorkspaceReopened(workspaceId: string, transport?: MailTransport): Promise<number> {
  return mailOwners(workspaceId, (name, _contact, site) => ({
    subject: "Your Ziffr Workspace is open again",
    paragraphs: [
      `Good news: your Workspace "${name}" is open again.`,
      "Everything works as before, including links, emails, Feeds and Webhooks. You do not need to do anything.",
    ],
    button: { label: "Open Ziffr", url: site || "/" },
  }), transport);
}
