// A running trial in the Workspace's settings (GLOSSARY: Trial Workspace, Workspace Export): when it ends, and quiet links
// to Try it and to the two downloads. Shown to its Owner only; each link's own page or file checks that again.
import Link from "next/link";

const LINK = "inline-flex min-h-11 items-center underline underline-offset-2 md:min-h-0";

/** The trial's end and its links. `keeps`: the Workspace stays after the trial. */
export function TrialLinks({ endsAt, keeps }: { endsAt: string; keeps: boolean }) {
  return (
    <div className="text-sm text-muted-foreground">
      <p>Your trial ends on {endsAt.slice(0, 10)}. {keeps ? "Your Workspace then stays." : "Upgrade to keep it, or take your numbers with you."}</p>
      <p className="flex flex-wrap gap-x-4">
        <Link href="/try" className={LINK}>Try it</Link>
        <a href="/try/download" className={LINK}>Download your values</a>
        <Link href="/settings/export" className={LINK}>Workspace Export</Link>
      </p>
    </div>
  );
}
