// A Pack Draft's "Set-up questions" (spec 0073, ticket 4; GLOSSARY: Pack Draft, Set up). Its creator's alone.
import { packDraftSetUp } from "@ziffr/core/pack-draft-steps";
import { numberStyleOf } from "@ziffr/core/workspace-settings";
import { DraftQuestions } from "../../../draft-questions";
import { draftViewer, DraftFrame, DraftRefused, readOrSay } from "../frame";

export default async function PackDraftQuestionsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, actor } = await draftViewer(params);
  const { read: draft, says } = await readOrSay(packDraftSetUp(actor, id));
  if (!draft) return <DraftRefused says={says!} />;
  const numberStyle = await numberStyleOf(actor.workspaceId);
  return (
    <DraftFrame id={draft.id} name={draft.tried.pack.name} step={3} wide>
      {/* A saved draft starts the fields anew, from what was saved. */}
      <DraftQuestions key={draft.updatedAt} draft={draft} viewer={actor.personId} numberStyle={numberStyle} />
    </DraftFrame>
  );
}
