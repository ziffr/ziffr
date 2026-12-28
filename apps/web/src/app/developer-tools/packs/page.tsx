// Developer, Packs (specs 0072 and 0073; GLOSSARY: Developer tools, Pack Draft): your own Starter Kit drafts, with new,
// upload, edit, download and test. Without drafts switched on, the Starter Kits page exports and imports.
import Link from "next/link";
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
  const drafts = !(await isDemo()) && mayHavePackDrafts(actor) ? await listPackDrafts(actor) : null;
  const publishing = !!drafts?.length && (await packPublishing(actor)) === "on";
  return (
    <>
      <DeveloperHeader at="packs" />
      {drafts ? <MyPacks drafts={drafts} publishing={publishing} /> : (
        <p className="text-sm text-muted-foreground">Starter Kit drafts are not switched on here. <Link href="/settings/starter-kits" className="underline underline-offset-2">Export or import a Starter Kit</Link> on the Starter Kits page.</p>
      )}
      <p className="mt-4 text-sm text-muted-foreground">Your Starter Kits stay in your Ziffr. To sell one, download the file and publish it where you publish.</p>
    </>
  );
}
