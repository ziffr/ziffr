// A Pack Draft's "Publish" (spec 0073, ticket 9; GLOSSARY: Pack Draft, Hand-over). Its creator's alone. The page itself
// sends nothing: Publish opens a tab of its own, with no way back to this one, which hands the file to the Marketplace.
import Link from "next/link";
import { PACK_PUBLISH_OFF, packPublishing } from "@ziffr/core/pack-draft-publish";
import { previewPackDraft } from "@ziffr/core/pack-draft-steps";
import { listPackDrafts } from "@ziffr/core/pack-drafts";
import { Button, buttonVariants } from "@/components/ui/button";
import { stepName, stepPath } from "../../../draft-steps";
import { PublishDetails, publishStateName } from "../../../publish-state";
import { draftViewer, DraftFrame, DraftRefused, readOrSay } from "../frame";

export default async function PackDraftPublishPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, actor } = await draftViewer(params);
  const { read: draft, says } = await readOrSay(previewPackDraft(actor, id));
  if (!draft) return <DraftRefused says={says!} />;
  const [publishing, drafts] = await Promise.all([packPublishing(actor), listPackDrafts(actor)]);
  const status = drafts.find((d) => d.id === draft.id)?.publish ?? null;
  return (
    <DraftFrame id={draft.id} name={draft.name || "Pack Draft"} step={5}>
      <div className="max-w-2xl space-y-4 text-sm">
        {status && (
          <section aria-label="Where it stands" className="space-y-1">
            <p className="font-medium">{publishStateName(status)}</p>
            <PublishDetails status={status} />
          </section>
        )}
        {publishing !== "on" ? (
          <>
            <p>{publishing === "practice" ? "This is a Practice Workspace, which sends nothing out. Publish from a Workspace of your own, or download the file and upload it on the Marketplace." : PACK_PUBLISH_OFF}</p>
            <Link href="/settings/packs" className="inline-flex min-h-11 items-center underline">Download JSON in My Packs</Link>
          </>
        ) : draft.problems.length ? (
          <>
            <p>Publish waits until these are fixed:</p>
            <ul className="space-y-1">
              {draft.problems.map((p, i) => (
                <li key={i} className="[overflow-wrap:anywhere]">
                  {p.message} <Link href={stepPath(id, p.step)} className="inline-flex min-h-11 items-center underline">Go to {stepName(p.step)}</Link>
                </li>
              ))}
            </ul>
            <Button disabled>Publish</Button>
          </>
        ) : (
          <>
            <p>Publish opens the Marketplace. There you read what arrived and confirm it with a code. Ziffr sets the version number and holds no Marketplace password.</p>
            <p className="text-muted-foreground [overflow-wrap:anywhere]">The Marketplace gets the Pack’s file and lists it as by {draft.preview?.manifest.author.name}. The file holds that name and every text in the Pack. The Marketplace also gets the address of this Ziffr and your browser’s network address. It gets no value.</p>
            {/* A new tab with no opener: whatever the Marketplace’s window does, this tab stays where it is. */}
            <a href={`${stepPath(id, 5)}/send`} target="_blank" rel="noopener" className={buttonVariants({ className: "h-11" })}>Publish</a>
          </>
        )}
      </div>
    </DraftFrame>
  );
}
