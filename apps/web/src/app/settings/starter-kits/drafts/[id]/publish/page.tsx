// A Pack Draft's "Publish" (spec 0073, ticket 9; GLOSSARY: Pack Draft, Hand-over). Its creator's alone: where the last
// try stands, what is still missing, what will happen and one button. The page itself hands nothing over: the button
// opens a tab of its own, with no way back to this one, which hands the file to the Marketplace.
import Link from "next/link";
import { readPackDraftClassification } from "@ziffr/core/pack-draft-classification";
import { PACK_PUBLISH_OFF, packPublishing } from "@ziffr/core/pack-draft-publish";
import { classificationProblem } from "@ziffr/pack/audience";
import { previewPackDraft } from "@ziffr/core/pack-draft-steps";
import { listPackDrafts } from "@ziffr/core/pack-drafts";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LONG_BUTTON, STEP_SAYS, stepPath } from "../../../draft-steps";
import { HAVE_READY, PublishSteps } from "../../../publish-steps";
import { publishButton } from "../../../publish-words";
import { ToFinish } from "../../../to-finish";
import { WhereItStands } from "../../../where-it-stands";
import { draftViewer, DraftFrame, DraftRefused, readOrSay } from "../frame";
import { Classification } from "./classification";

export default async function PackDraftPublishPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, actor } = await draftViewer(params);
  const { read: draft, says } = await readOrSay(previewPackDraft(actor, id));
  if (!draft) return <DraftRefused says={says!} />;
  const [publishing, drafts, forWhom] = await Promise.all([packPublishing(actor), listPackDrafts(actor), readOrSay(readPackDraftClassification(actor, id))]);
  const status = drafts.find((d) => d.id === draft.id)?.publish ?? null;
  const on = publishing === "on";
  // Publishing refuses a draft that leaves "Whom it is for" open (spec 0140), so it counts as missing here too.
  const unanswered = forWhom.read ? classificationProblem(forWhom.read.audience) : null;
  const missing = draft.problems.length > 0 || unanswered !== null;
  const heading = !on
    ? { todo: "Download your Starter Kit and upload it on the Marketplace", next: "Next: My Starter Kits, where Download JSON saves the file." }
    : missing ? { todo: "Finish what is missing, then publish", next: "Next, once the list is empty: a new tab with one button, which opens the Marketplace window." }
      : STEP_SAYS[5];
  return (
    <DraftFrame id={draft.id} name={draft.name || "Starter Kit Draft"} step={5} says={heading}>
      <div className="layout-reading space-y-4 text-sm [overflow-wrap:anywhere]">
        <WhereItStands id={draft.id} status={status} ask={on} />
        {/* Keyed by the draft's state, so a save elsewhere shows after a refresh. Left out for a draft whose file no
            longer passes the checks: the list below says what is missing. */}
        {forWhom.read && <Classification key={forWhom.read.updatedAt} id={draft.id} read={forWhom.read} />}
        {!on ? (
          <>
            <p>{publishing === "practice" ? "This is a Nordwind Workspace, which sends nothing out. Publish from a Workspace of your own, or download the file and upload it on the Marketplace." : PACK_PUBLISH_OFF}</p>
            <Link href="/developer-tools/packs" className={cn(buttonVariants(), LONG_BUTTON)}>Go to My Starter Kits to download the file</Link>
          </>
        ) : (
          <>
            {!missing && <p className="font-medium">Nothing is missing.</p>}
            {unanswered && <p className="font-medium">{unanswered} Then press Save. <a href="#whom" className="inline-flex min-h-11 items-center font-normal underline md:min-h-0">Go to Whom it is for</a></p>}
            <ToFinish id={draft.id} problems={draft.problems} title="Still missing" here={5} />
            <p>{HAVE_READY}</p>
            {missing ? (
              <div className="space-y-1">
                <Button disabled className={LONG_BUTTON}>{publishButton(status?.state)}</Button>
                <p className="text-muted-foreground">The button works once nothing is missing.</p>
              </div>
            ) : (
              // A new tab with no opener: whatever the Marketplace’s window does, this tab stays where it is.
              <a href={`${stepPath(id, 5)}/send`} target="_blank" rel="noopener" className={cn(buttonVariants(), LONG_BUTTON)}>{publishButton(status?.state)}</a>
            )}
            <PublishSteps />
            <p>Publishing an update? The new tab has a field for what’s new in this version.</p>
            <p>The Marketplace lists your Starter Kit as by <strong>{draft.preview?.manifest.author.name ?? "the author you name"}</strong>. It gets no value.</p>
            <details>
              <summary className="cursor-pointer py-3 font-medium">What the Marketplace gets, and the version number</summary>
              <p className="text-muted-foreground">The Marketplace gets the Starter Kit’s file. The file holds the author’s name and every text in the Starter Kit. The Marketplace also gets the address of this Ziffr and your browser’s network address. It gets no value. Ziffr sets the version number and holds no Marketplace password.</p>
            </details>
          </>
        )}
      </div>
    </DraftFrame>
  );
}
