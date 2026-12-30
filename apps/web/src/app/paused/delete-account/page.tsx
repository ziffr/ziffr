// Delete your account for someone whose access an Organisation has paused (GLOSSARY: Organisation Block, Deleted person;
// spec 0114, spec 0071): they may have no Workspace and so no Your profile. Their own Memberships and Workspace names only.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { myAccountDeletion, planAccountDeletion } from "@ziffr/core/account-deletion";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { pausedPerson } from "../account";
import { PausedDeleteForm } from "./form";

export const metadata: Metadata = { title: "Delete your account" };

/** The plan, then the emailed code. Anyone who is not paused goes to the app, where Your profile has this. */
export default async function PausedDeletePage() {
  const actor = await pausedPerson();
  if (!actor) redirect("/");
  const [plan, waiting] = await Promise.all([planAccountDeletion(actor), myAccountDeletion(actor)]);
  // A waiting deletion, the one just confirmed included, is shown on the paused page with its day and Keep my account.
  if (waiting) redirect("/paused");
  return (
    <AuthShell>
      <AuthHeading title="Delete your account" />
      <PausedDeleteForm plan={plan} />
      <p className="mt-6 text-sm"><Link href="/paused" className="inline-flex min-h-11 items-center underline">Back</Link></p>
    </AuthShell>
  );
}
