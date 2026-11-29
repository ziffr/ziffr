// One Pack Draft's "What's in it" (spec 0073, ticket 3; GLOSSARY: Pack Draft): what it holds, "Take it again" and
// adding more. Its creator's alone: anyone else's draft is not found, as one that does not exist.
import { packDraftItems, packDraftOptions } from "@ziffr/core/pack-draft-items";
import { WhatsIn } from "../../whats-in";
import { DraftItems } from "../../draft-items";
import { draftViewer, DraftFrame, DraftRefused, readOrSay } from "./frame";

export default async function PackDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, actor } = await draftViewer(params);
  // A draft that no longer passes the checks of a Pack says why, in the core's words.
  const { read: draft, says } = await readOrSay(packDraftItems(actor, id));
  if (!draft) return <DraftRefused says={says!} />;
  const options = await packDraftOptions(actor);
  return (
    <DraftFrame id={draft.id} name={draft.name} step={1}>
      <div className="space-y-8">
        <section aria-labelledby="whats-in">
          <h2 id="whats-in" className="mb-2 text-sm font-medium">What&apos;s in it</h2>
          {/* The list learns only whether an item can be taken again, not what it was copied from. */}
          <DraftItems draftId={draft.id} items={draft.items.map((i) => ({ key: i.key, kind: i.kind, name: i.name, detail: i.detail, canRetake: i.from !== null }))} />
        </section>
        <section aria-labelledby="add-more">
          <h2 id="add-more" className="mb-2 text-sm font-medium">Add more</h2>
          {/* The browser does get the ids of what the viewer's own draft took (“deck:5”), to show it as in the Pack. */}
          <WhatsIn options={options} draftId={draft.id} held={draft.items.flatMap((i) => (i.from ? [i.from] : []))} />
        </section>
      </div>
    </DraftFrame>
  );
}
