// Which figure goes where in one of the person's own PowerPoint files (spec 0118, ticket 7; GLOSSARY: Fill Spot, Period
// Rule). Desktop-first. Switched off until ticket 10. The core answers only the uploader and only the Metrics they see.
import Link from "next/link";
import { notFound } from "next/navigation";
import { mappingScreen, mayHaveOwnPowerpoints } from "@ziffr/ee-own-powerpoint";
import { DesktopOnly } from "@/components/desktop-only";
import { PageHeader } from "@/components/page-header";
import { forPeople } from "@/lib/action-result";
import { isDemo } from "@/lib/auth";
import { ownPowerpointOn } from "@/lib/own-powerpoint-switch";
import { currentActor } from "@/lib/viewer";
import { Mapping } from "./mapping";
import { NewVersion } from "./new-version";

export default async function OwnPowerpointPage({ params }: { params: Promise<{ id: string }> }) {
  if (!ownPowerpointOn() || (await isDemo())) notFound();
  const actor = await currentActor();
  if (!mayHaveOwnPowerpoints(actor)) notFound();
  const { id } = await params;
  const read = await mappingScreen(actor, id).then(
    (screen) => ({ screen, words: "" }),
    (error: unknown) => {
      const words = forPeople(error);
      if (words === null) throw error;
      return { screen: null, words };
    },
  );
  const back = <Link href="/decks/own-powerpoint" className="text-sm underline">Your files</Link>;
  return (
    <>
      <PageHeader title={read.screen?.name ?? "Your PowerPoint"} sub="Say which number is which Metric. What you leave stays as typed.">{back}</PageHeader>
      <DesktopOnly path={`/decks/own-powerpoint/${id}`} />
      {read.screen ? (
        <>
          <NewVersion id={id} />
          {/* Keyed by the version: a new file starts the screen again with what was carried over. */}
          <Mapping key={read.screen.version} id={id} screen={read.screen} />
        </>
      ) : <p role="alert">{read.words}</p>}
    </>
  );
}
