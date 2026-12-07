// Download my data on a page of its own (GLOSSARY: Personal Data Download), for someone who cannot reach Your profile:
// without a Workspace, with a closed one or an ended trial. It reads nothing of any Workspace.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { myDataSignedInRecently } from "@ziffr/core/personal-data";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { MyDataDownload } from "@/components/my-data-download";
import { isDemo, personFor, sessionUser } from "@/lib/auth";
import { sessionStartedAt } from "@/lib/session-start";

export const metadata: Metadata = { title: "Download my data" };

/** The button, for the signed-in person only; the demo's people are made up and have nothing to download. */
export default async function MyDataPage() {
  if (await isDemo()) redirect("/");
  const user = await sessionUser();
  if (!user) redirect("/login?next=%2Fmy-data");
  const personId = await personFor(user);
  return (
    <AuthShell>
      <AuthHeading title="Download my data" />
      <MyDataDownload signedInRecently={await myDataSignedInRecently({ personId }, { sessionStartedAt: await sessionStartedAt() })} />
      <p className="mt-6 text-sm"><Link href="/" className="inline-flex min-h-11 items-center underline">Back to Ziffr</Link></p>
    </AuthShell>
  );
}
