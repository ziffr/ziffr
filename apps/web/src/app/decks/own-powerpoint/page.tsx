// "Fill your own PowerPoint" (spec 0118, ticket 7; GLOSSARY: Fill Spot): the person's own files, to upload, open and
// delete. Desktop-first. Switched off until ticket 10; never in the demo or for a Guest. Only the uploader's own files.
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
  if (!ownPowerpointOn() || (await isDemo())) notFound();
  const actor = await currentActor();
  if (!mayHaveOwnPowerpoints(actor)) notFound();
  const files = await listOwnPowerpoints(actor);
  const included = (await featureAccess(actor, "own_powerpoint")).value !== false;
  return (
    <>
      <PageHeader title="Fill your own PowerPoint" sub="Upload a presentation you already use and say which number is which Metric. Only you see your files." />
      <DesktopOnly path="/decks/own-powerpoint" />
      <Files files={files.map(({ id, name, bytes, updatedAt }) => ({ id, name, bytes, day: updatedAt.slice(0, 10) }))} included={included} />
    </>
  );
}
