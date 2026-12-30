// A Pack Draft's "Tell people" (spec 0073, ticket 4; GLOSSARY: Pack Draft, Pack Guide). Its creator's alone.
import { packDraftAbout } from "@ziffr/core/pack-draft-steps";
import { DraftAbout } from "../../../draft-about";
import { draftViewer, DraftFrame, DraftRefused, readOrSay } from "../frame";

export default async function PackDraftAboutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, actor } = await draftViewer(params);
  const { read: about, says } = await readOrSay(packDraftAbout(actor, id));
  if (!about) return <DraftRefused says={says!} />;
  return (
    <DraftFrame id={about.id} name={about.name} step={2} wide>
      {/* A saved draft starts the fields anew, from what was saved. */}
      <DraftAbout key={about.updatedAt} about={about} />
    </DraftFrame>
  );
}
