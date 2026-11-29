// "Create a Pack" (spec 0073, ticket 3; GLOSSARY: Pack Draft): step 1, "What's in it", for a new draft. Only while
// Pack Drafts are switched on, for Owners, Admins and Members, never in the demo; the core checks all of it again.
import { notFound } from "next/navigation";
import Link from "next/link";
import { mayHavePackDrafts } from "@ziffr/core/pack-drafts";
import { packDraftOptions } from "@ziffr/core/pack-draft-items";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { DesktopOnly } from "@/components/desktop-only";
import { WhatsIn } from "../whats-in";

export default async function NewPackPage() {
  const actor = await currentActor();
  if ((await isDemo()) || !mayHavePackDrafts(actor)) notFound();
  // Names and ids of what this person may take, and nothing else of it.
  const options = await packDraftOptions(actor);
  return (
    <>
      <Link href="/settings/packs?view=mine" className="inline-flex min-h-11 items-center text-sm underline">Back to Packs</Link>
      <PageHeader title="Create a Pack" sub="Pick what is in it. Only you see the draft." />
      <DesktopOnly path="/settings/packs/new" />
      <WhatsIn options={options} />
    </>
  );
}
