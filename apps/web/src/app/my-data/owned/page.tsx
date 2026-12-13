// Download what you own in a Workspace that is going to be deleted (issue #2946; GLOSSARY: Personal Data Download). It lists
// only the closing Workspaces of the signed-in person, each with a download button; it reads no Metric.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { myDataSignedInRecently } from "@ziffr/core/personal-data";
import { ownedDownloadsOpenTo } from "@ziffr/core/owned-data-download";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { signInAgainForMyData } from "@/app/auth-actions";
import { isDemo, personFor, sessionUser } from "@/lib/auth";
import { sessionStartedAt } from "@/lib/session-start";

export const metadata: Metadata = { title: "Download what you own" };

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso));

/** One download button per closing Workspace of the signed-in person. */
export default async function OwnedPage() {
  if (await isDemo()) redirect("/");
  const user = await sessionUser();
  if (!user) redirect("/login?next=%2Fmy-data%2Fowned");
  const personId = await personFor(user);
  const closing = await ownedDownloadsOpenTo(personId);
  const recent = await myDataSignedInRecently({ personId }, { sessionStartedAt: await sessionStartedAt() });
  return (
    <AuthShell>
      <AuthHeading title="Download what you own" />
      <div className="space-y-4 text-sm">
        {closing.length ? closing.map((w) => (
          <form key={w.workspaceId} method={recent ? "post" : undefined} action={recent ? "/my-data/owned/download" : signInAgainForMyData} className="space-y-2">
            <input type="hidden" name="workspace" value={w.workspaceId} />
            <p>{w.name} will be deleted on {day(w.runAt)}. Your Metrics, their values and notes, and your dashboards and decks come as one file.{!recent && " It asks for a sign-in from the last 10 minutes."}</p>
            <Button type="submit" variant="outline" className="h-auto min-h-11 w-full whitespace-normal py-2">{recent ? `Download what you own in ${w.name}` : "Sign in again to download"}</Button>
          </form>
        )) : <p>No Workspace of yours is waiting to be deleted.</p>}
      </div>
      <p className="mt-6 text-sm"><Link href="/" className="inline-flex min-h-11 items-center underline">Back to Ziffr</Link></p>
    </AuthShell>
  );
}
