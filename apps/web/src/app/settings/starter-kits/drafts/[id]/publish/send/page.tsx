// The page a Pack Draft is handed over from (spec 0073, ticket 9; GLOSSARY: Hand-over): a tab of its own that holds
// nothing else, opened without an opener. The Marketplace's window may navigate only this tab. It keeps the app's
// referrer policy (strict-origin-when-cross-origin), so the form's Origin header is this Installation's, and the app
// sets no Content-Security-Policy form-action that would have to name the Marketplace.
import { packPublishing, packWasPublished, PACK_PUBLISH_OFF } from "@ziffr/core/pack-draft-publish";
import { packDraftFlows } from "@ziffr/core/pack-draft-flows";
import { readPackDraft } from "@ziffr/core/pack-drafts";
import { draftViewer, DraftFrame, DraftRefused, readOrSay } from "../../frame";
import { SendPack } from "./send-pack";

const SAYS = { todo: "Publish in the Marketplace window", next: "Next: the Marketplace asks for your email address there, and this tab then says what happened." };

export default async function PackDraftSendPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, actor } = await draftViewer(params);
  const { read: draft, says } = await readOrSay(readPackDraft(actor, id));
  if (!draft) return <DraftRefused says={says!} />;
  const publishing = await packPublishing(actor);
  return (
    <DraftFrame id={draft.id} name="Publish to the Marketplace" step={5} says={SAYS} stay>
      {publishing === "on" ? <SendPack id={draft.id} flows={(await packDraftFlows(actor, id)).flows} update={await packWasPublished(actor, draft.id)} /> : <p className="text-sm">{publishing === "practice" ? "This is a Nordwind Workspace, which sends nothing out." : PACK_PUBLISH_OFF}</p>}
    </DraftFrame>
  );
}
