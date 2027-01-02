// "Fill your own PowerPoint" (spec 0118, ticket 7; GLOSSARY: Fill Spot): the person's own files, to upload, open and
// delete. Desktop-first. Never in the demo
// or for a Guest. Switched off, or left out of the plan, it is there only for someone who still has files to delete.
// Only the uploader's own files.
import { notFound } from "next/navigation";
import { featureAccess } from "@ziffr/core/feature-access";
import { listOwnPowerpoints, mayHaveOwnPowerpoints } from "@ziffr/ee-own-powerpoint";
import { DesktopOnly } from "@/components/desktop-only";
import { PageHeader } from "@/components/page-header";
import { isDemo } from "@/lib/auth";
import { ownPowerpointOn } from "@/lib/own-powerpoint-switch";
import { currentActor } from "@/lib/viewer";
import { Files } from "./files";

export default async function OwnPowerpointsPage() {
  if (await isDemo()) notFound();
  const actor = await currentActor();
  if (!mayHaveOwnPowerpoints(actor)) notFound();
  const files = await listOwnPowerpoints(actor);
  const included = ownPowerpointOn() && (await featureAccess(actor, "own_powerpoint")).value !== false;
  if (!included && !files.length) notFound();
  return (
    <>
      <PageHeader title="Fill your own PowerPoint" sub="Upload a presentation you already use and say which number is which Metric. Only you see your files." />
      <DesktopOnly path="/decks/own-powerpoint" />
      <Files files={files.map(({ id, name, bytes, updatedAt }) => ({ id, name, bytes, day: updatedAt.slice(0, 10) }))} included={included} />
    </>
  );
}
