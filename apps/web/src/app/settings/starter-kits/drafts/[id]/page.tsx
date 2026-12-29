// One Pack Draft's "What's in it" (spec 0073, ticket 3; GLOSSARY: Pack Draft): what it holds, "Take it again" and
// adding more. Its creator's alone: anyone else's draft is not found, as one that does not exist.
import Link from "next/link";
import { packDraftItems, packDraftOptions } from "@ziffr/core/pack-draft-items";
import { packDraftFeeds } from "@ziffr/core/pack-draft-feed";
import { packDraftFlows } from "@ziffr/core/pack-draft-flows";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LONG_BUTTON, stepPath } from "../../draft-steps";
import { WhatsIn } from "../../whats-in";
import { DraftItems } from "../../draft-items";
import { DraftAutomation } from "../../draft-automation";
import { draftViewer, DraftFrame, DraftRefused, readOrSay } from "./frame";

export default async function PackDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, actor } = await draftViewer(params);
  // A draft that no longer passes the checks of a Pack says why, in the core's words.
  const { read: draft, says } = await readOrSay(packDraftItems(actor, id));
  if (!draft) return <DraftRefused says={says!} />;
  const [options, feeds, flows] = await Promise.all([packDraftOptions(actor), packDraftFeeds(actor, id), packDraftFlows(actor, id)]);
  return (
    <DraftFrame id={draft.id} name={draft.name} step={1}>
      <div className="space-y-8">
        <div className="layout-reading space-y-3">
          <p className="text-sm">Whoever installs your Starter Kit gets what is listed here. Removing something changes only the draft, never your Workspace.</p>
          <Link href={stepPath(draft.id, 2)} className={cn(buttonVariants(), LONG_BUTTON)}>Go to step 2: Tell people</Link>
        </div>
        <section aria-labelledby="whats-in">
          <h2 id="whats-in" className="mb-2 text-sm font-medium">What&apos;s in it</h2>
          {/* The list learns only whether an item can be taken again, not what it was copied from. */}
          <DraftItems draftId={draft.id} items={draft.items.map((i) => ({ key: i.key, kind: i.kind, name: i.name, detail: i.detail, canRetake: i.from !== null }))} />
        </section>
        <DraftAutomation draftId={draft.id} feeds={feeds} flows={flows} />
        {/* Folded, unless there is nothing in the Pack yet. */}
        <details open={draft.items.length === 0}>
          <summary className="cursor-pointer py-3 text-sm font-medium">Add more to the Starter Kit</summary>
          {/* The browser does get the ids of what the viewer's own draft took (“deck:5”), to show it as in the Pack. */}
          <WhatsIn options={options} draftId={draft.id} held={draft.items.flatMap((i) => (i.from ? [i.from] : []))} />
        </details>
      </div>
    </DraftFrame>
  );
}
