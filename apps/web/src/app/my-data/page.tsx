// Download my data on a page of its own (GLOSSARY: Personal Data Download), for someone who cannot reach Your profile:
// without a Workspace, with a closed one or an ended trial. It reads nothing inside any Workspace. The last Organisation Admin
// can also name another here (GLOSSARY: Organisation Admin), so someone without a Workspace is not left unable to.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { MyDataDownload } from "@/components/my-data-download";
import { NameMySuccessor } from "@/components/name-my-successor";
import { isDemo, personFor, sessionUser } from "@/lib/auth";
import { myOrganisationsNeedingAdmin } from "@ziffr/core/organisation-people";

export const metadata: Metadata = { title: "Download my data" };

/** The button, for the signed-in person only; the demo's people are made up and have nothing to download. */
export default async function MyDataPage() {
  if (await isDemo()) redirect("/");
  const user = await sessionUser();
  if (!user) redirect("/login?next=%2Fmy-data");
  const personId = await personFor(user);
  const needing = await myOrganisationsNeedingAdmin({ personId, workspaceId: "" });
  return (
    <AuthShell>
      <AuthHeading title="Download my data" />
      <MyDataDownload />
      {needing.length > 0 && (
        <section aria-labelledby="org-admin" className="mt-8 flex flex-col gap-3 text-sm">
          <h2 id="org-admin" className="text-base font-medium">Your Organisation needs another Admin</h2>
          <p className="text-muted-foreground">You are the only Organisation Admin who can act. Your account cannot be deleted until there is another.</p>
          {needing.map((o) => <NameMySuccessor key={o.organisationId} organisation={o} />)}
        </section>
      )}
      <p className="mt-6 text-sm"><Link href="/" className="inline-flex min-h-11 items-center underline">Back to Ziffr</Link></p>
    </AuthShell>
  );
}
