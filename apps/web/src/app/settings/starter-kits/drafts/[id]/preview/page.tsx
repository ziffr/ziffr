// A Pack Draft's "Preview" (spec 0073, ticket 4; GLOSSARY: Pack Draft, Preview). Its creator's alone; it installs and
// publishes nothing.
import { packDraftFlows } from "@ziffr/core/pack-draft-flows";
import { previewPackDraft } from "@ziffr/core/pack-draft-steps";
import { numberStyleOf } from "@ziffr/core/workspace-settings";
import { DraftPreview } from "../../../draft-preview";
import { draftViewer, DraftFrame, DraftRefused, readOrSay } from "../frame";

export default async function PackDraftPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, actor } = await draftViewer(params);
  const { read: draft, says } = await readOrSay(previewPackDraft(actor, id));
  if (!draft) return <DraftRefused says={says!} />;
  // Flows that cannot be read are listed under "Finish these before you publish", so the preview still opens.
  const [numberStyle, flows] = await Promise.all([numberStyleOf(actor.workspaceId), packDraftFlows(actor, id).then((f) => f.flows).catch(() => [])]);
  return (
    <DraftFrame id={draft.id} name={draft.name || "Starter Kit Draft"} step={4}>
      <DraftPreview draft={draft} flows={flows} viewer={actor.personId} numberStyle={numberStyle} />
    </DraftFrame>
  );
}
