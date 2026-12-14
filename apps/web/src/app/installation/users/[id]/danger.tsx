"use client";
// The Danger zone of a person's page (spec 0084 ticket B6; GLOSSARY: Blocked User): block and unblock as the Users table has
// them, the account deletion that already exists, and the two requests that come in a later ticket, shown but off. It holds
// only what the page shows; the core decides.
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { DeleteAccount } from "../delete-account";
import { deleteAccountReason } from "../delete-account-reason";
import { useUserActions, type ActionUser } from "../user-actions";

/** The Danger zone for one User. */
export function PersonDanger({ user: u }: { user: ActionUser }) {
  const a = useUserActions(u);
  return (
    <section aria-labelledby="danger" className="rounded-[var(--radius-card)] border border-destructive/60 p-4">
      {a.dialog}
      <h2 id="danger" className="mb-2 font-medium text-destructive">Danger zone</h2>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={a.pending} onClick={a.signOut}>Sign out everywhere</Button>
        {u.status === "blocked" ? (<>
          <Button type="button" variant="outline" size="sm" disabled={a.pending} onClick={a.endAgain}>End their access again</Button>
          <Button type="button" variant="outline" size="sm" disabled={a.pending} onClick={a.unblock}>Unblock</Button>
        </>) : a.mayBlock && <Button type="button" variant="destructive" size="sm" disabled={a.pending} onClick={a.block}>Block</Button>}
        {a.mayBlock && <DeleteAccount userId={u.userId} who={a.who} email={u.email} reason={deleteAccountReason(u.roles)} />}
        {a.mayBlock && u.email && <Link href={`/installation/users/${u.userId}/delete`} className={buttonVariants({ variant: "outline", size: "sm" })}>Delete account and its Workspaces</Link>}
        <Button type="button" variant="outline" size="sm" disabled>Erase now</Button>
      </div>
      <p className="mt-2 max-w-[62ch] text-xs text-muted-foreground">Erase now comes in a later release; it does nothing yet.</p>
    </section>
  );
}
