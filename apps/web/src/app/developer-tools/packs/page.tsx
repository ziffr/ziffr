// Developer, Packs (specs 0072 and 0073; GLOSSARY: Developer tools, Pack Draft): your own Starter Kit drafts, with new,
// upload, edit, download and test. Where drafts are off for the person, the tab is hidden and this address leads to the first tab.
import { redirect } from "next/navigation";
import { listPackDrafts, mayHavePackDrafts } from "@ziffr/core/pack-drafts";
import { packPublishing } from "@ziffr/core/pack-draft-publish";
import { MyPacks } from "@/app/settings/starter-kits/my-packs";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { DeveloperHeader } from "../header";

export default async function DeveloperPacksPage() {
  const actor = await currentActor();
  if (actor.role === "guest") redirect("/metrics");
  if ((await isDemo()) || !mayHavePackDrafts(actor)) redirect("/developer-tools");
  const drafts = await listPackDrafts(actor);
  const publishing = !!drafts.length && (await packPublishing(actor)) === "on";
  return (
    <>
      <DeveloperHeader at="packs" />
      <MyPacks drafts={drafts} publishing={publishing} />
      <p className="mt-4 text-sm text-muted-foreground">Your Starter Kits stay in your Ziffr. To sell one, download the file and publish it where you publish.</p>
    </>
  );
}
