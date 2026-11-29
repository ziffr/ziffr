// One Pack Draft's "What's in it" (spec 0073, ticket 3; GLOSSARY: Pack Draft): what it holds, "Take it again" and
// adding more. Its creator's alone: anyone else's draft is not found, as one that does not exist.
import { notFound } from "next/navigation";
import Link from "next/link";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { mayHavePackDrafts } from "@ziffr/core/pack-drafts";
import { packDraftItems, packDraftOptions } from "@ziffr/core/pack-draft-items";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { DesktopOnly } from "@/components/desktop-only";
import { WhatsIn } from "../../whats-in";
import { DraftItems } from "../../draft-items";

export default async function PackDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, actor] = await Promise.all([params, currentActor()]);
  if ((await isDemo()) || !mayHavePackDrafts(actor)) notFound();
  // A draft that no longer passes the checks of a Pack says why, in the core's words.
  const draft = await packDraftItems(actor, id).catch((e: unknown) => {
    if (e instanceof Forbidden) notFound();
    if (e instanceof Refused) return e.message;
    throw e;
  });
  const back = <Link href="/settings/packs" className="inline-flex min-h-11 items-center text-sm underline">Back to Packs</Link>;
  if (typeof draft === "string") {
    return (
      <>
        {back}
        <PageHeader title="Pack Draft" />
        <p role="alert" className="text-sm [overflow-wrap:anywhere]">{draft}</p>
      </>
    );
  }
  const options = await packDraftOptions(actor);
  return (
    <>
      {back}
      <PageHeader title={draft.name} sub="A Pack Draft. Only you see it." />
      <DesktopOnly path={`/settings/packs/drafts/${draft.id}`} />
      <div className="space-y-8">
        <section aria-labelledby="whats-in">
          <h2 id="whats-in" className="mb-2 text-sm font-medium">What&apos;s in it</h2>
          {/* The list learns only whether an item can be taken again, not what it was copied from. */}
          <DraftItems draftId={draft.id} items={draft.items.map((i) => ({ key: i.key, kind: i.kind, name: i.name, canRetake: i.from !== null }))} />
        </section>
        <section aria-labelledby="add-more">
          <h2 id="add-more" className="mb-2 text-sm font-medium">Add more</h2>
          {/* The browser does get the ids of what the viewer's own draft took (“deck:5”), to show it as in the Pack. */}
          <WhatsIn options={options} draftId={draft.id} held={draft.items.flatMap((i) => (i.from ? [i.from] : []))} />
        </section>
      </div>
    </>
  );
}
