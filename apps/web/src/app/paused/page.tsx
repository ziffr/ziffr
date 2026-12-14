// What a person reads whose access an Organisation paused (GLOSSARY: Organisation Block; spec 0114): that it is paused, by whom to
// ask, one button, and a way to sign out. Only the Organisation's name and its Admins' names are read; nothing a Workspace holds.
import { redirect } from "next/navigation";
import { organisationsPausingAccessOf } from "@ziffr/core/organisation-block-state";
import { signOut } from "@/app/auth-actions";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { viewerId } from "@/lib/viewer";
import { AskButton } from "./ask-button";

/** Says plainly that access is paused, and whom to ask. */
export default async function PausedPage() {
  const paused = await organisationsPausingAccessOf(await viewerId());
  // Nothing paused (any more): the usual way in.
  if (!paused.length) redirect("/");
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
      <div className="mt-6 flex flex-wrap items-center gap-x-6 text-sm">
        <a href="/my-data" className="inline-flex min-h-11 items-center underline">Download my data</a>
        <form action={signOut}><Button type="submit" variant="link" size="text" className="min-h-11 px-0 text-sm font-normal text-foreground underline">Sign out</Button></form>
      </div>
    </AuthShell>
  );
}
