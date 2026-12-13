"use client";
// What an Installation Admin may do with one User, shared by the Users table's row menu and the person's own page
// (spec 0084 ticket B6; GLOSSARY: User, Blocked User): sign out everywhere, block, unblock, each asked for again before it
// happens. It holds only what the page shows; the core decides and checks again.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { blockUser, endAccessAgain, signOutUser, unblockUser } from "@/app/installation-actions";
import type { RoleCounts } from "@ziffr/core/installation-users";
import { useConfirm, type ConfirmOptions } from "@/components/confirm-dialog";

/** The person an action is about: only what the confirmations name. */
export type ActionUser = { userId: string; name: string | null; email: string | null; status: "active" | "blocked" | "never_signed_in"; installationAdmin: boolean; you: boolean; roles?: RoleCounts };

/** The actions for one User, each asking first, and the dialog to draw once. */
export function useUserActions(u: ActionUser) {
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const router = useRouter();
  const who = u.name || u.email || "This User";
  const ask = async (question: ConfirmOptions, action: (id: string) => Promise<{ error: string } | { ok: true; message?: string }>) => {
    if (!(await confirm(question))) return;
    start(async () => {
      const r = await action(u.userId);
      if ("error" in r) toast.error("Not done", { description: r.error });
      else toast.success(r.message ?? "Done.");
      router.refresh();
    });
  };
  return {
    dialog, pending, who,
    mayBlock: !u.you && !u.installationAdmin,
    signOut: () => ask({
      title: `Sign ${who} out everywhere?`,
      description: u.you ? "Every browser and app of yours must sign in again, this one included. Access Keys and connected assistants keep working." : "Every browser and app of theirs must sign in again. Access Keys and connected assistants keep working.",
      confirmLabel: "Sign out everywhere", destructive: false,
    }, signOutUser),
    block: () => ask({
      title: `Block ${who}?`,
      description: "They are signed out everywhere and cannot sign in, and no message is sent to them until you unblock them. Everything they made is ended for good, in all their Workspaces: View Links, Access Keys and connected assistants, Feed Keys and the Feeds they made, Webhooks they made, their Personal Webhooks and Calendar Links. Unblocking does not bring these back. Their Workspaces, Metrics and shares stay as they are.",
      confirmLabel: "Block",
    }, blockUser),
    unblock: () => ask({ title: `Unblock ${who}?`, description: "They can sign in again. What blocking ended stays ended: their View Links, keys, connected assistants, Webhooks and Calendar Links are not brought back, and they make new ones if they need them.", confirmLabel: "Unblock", destructive: false }, unblockUser),
    endAgain: () => ask({ title: `End ${who}'s access again?`, description: "Use this if blocking said it could not end everything they made, or if they were blocked before blocking ended what they made. It ends what is still open, in all their Workspaces, and ends nothing twice.", confirmLabel: "End their access again", destructive: false }, endAccessAgain),
  };
}
