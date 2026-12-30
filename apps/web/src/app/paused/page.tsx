// What a person reads whose access an Organisation paused (GLOSSARY: Organisation Block; spec 0114): that it is paused, by whom to
// ask, one button, and a way to sign out. Only the Organisation's name and its Admins' names are read; nothing a Workspace holds.
import { redirect } from "next/navigation";
import { myAccountDeletion } from "@ziffr/core/account-deletion";
import { organisationsPausingAccessOf } from "@ziffr/core/organisation-block-state";
import { signOut } from "@/app/auth-actions";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { viewerId } from "@/lib/viewer";
import { pausedPerson } from "./account";
import { AskButton } from "./ask-button";
import { KeepButton } from "./keep-button";

/** Says plainly that access is paused, and whom to ask. */
export default async function PausedPage() {
  const paused = await organisationsPausingAccessOf(await viewerId());
  // Nothing paused (any more): the usual way in.
  if (!paused.length) redirect("/");
  // Null in the demo, which has no accounts to delete.
  const actor = await pausedPerson();
  const waiting = actor ? await myAccountDeletion(actor) : null;
  return (
    <AuthShell>
      <AuthHeading title="Your access is paused" />
      <ul className="space-y-4 text-sm">
        {paused.map((o) => (
          <li key={o.id} className="flex flex-col gap-2 break-words">
            <p><span className="font-medium">{o.name}</span> has paused your access to its Workspaces. Your Ziffr account is fine.</p>
            {o.admins.length > 0 && <p className="text-muted-foreground">Ask {o.admins.join(" or ")}.</p>}
            <AskButton organisationId={o.id} />
          </li>
        ))}
      </ul>
      {waiting && (
        <div role="status" className="mt-6 space-y-2 text-sm">
          <p>{waiting.path === "now" ? "Your account is being deleted." : `Your account will be deleted on ${new Date(waiting.runAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`}</p>
          <KeepButton />
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 text-sm">
        <a href="/my-data" className="inline-flex min-h-11 items-center underline">Download my data</a>
        {actor && !waiting && <a href="/paused/delete-account" className="inline-flex min-h-11 items-center underline">Delete my account</a>}
        <form action={signOut}><Button type="submit" variant="link" size="text" className="min-h-11 px-0 text-sm font-normal text-foreground underline">Sign out</Button></form>
      </div>
    </AuthShell>
  );
}
