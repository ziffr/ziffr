// "Create a Pack" (spec 0073, ticket 3; GLOSSARY: Pack Draft): step 1, "What's in it", for a new draft. Only while
// Pack Drafts are switched on, for Owners, Admins and Members, never in the demo; the core checks all of it again.
import { notFound } from "next/navigation";
import { mayHavePackDrafts } from "@ziffr/core/pack-drafts";
import { packDraftOptions } from "@ziffr/core/pack-draft-items";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { ListPage } from "@/components/page-templates";
import { PacksTrail } from "../trail";
import { DesktopOnly } from "@/components/desktop-only";
import { WhatsIn } from "../whats-in";

export default async function NewPackPage() {
  const actor = await currentActor();
  if ((await isDemo()) || !mayHavePackDrafts(actor)) notFound();
  // Names and ids of what this person may take, and nothing else of it.
  const options = await packDraftOptions(actor);
  return (
    <ListPage title="Create a Starter Kit" sub="Pick what is in it. Only you see the draft." trail={<PacksTrail href="/settings/starter-kits?view=mine" page="Create a Starter Kit" />}>
      <DesktopOnly path="/settings/starter-kits/new" />
      <WhatsIn options={options} />
    </ListPage>
  );
}
