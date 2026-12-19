// "Ask Ziffr key" of the Organisation (GLOSSARY: Model Key, Organisation, Organisation Admin; spec 0119): one key for the whole Organisation, which
// a Workspace's Owner or Admin may choose to copy into their Workspace. For the Organisation's Admins only; anyone else, and every Organisation
// without the Admin screens, gets the same "not found". Shows the last four characters and when it was set, never the key, and nothing of any Workspace.
import { notFound } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { formatDate } from "@ziffr/core/format";
import { MODEL_PROVIDERS } from "@ziffr/core/model-provider";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { organisationAdminScreensOn } from "@ziffr/core/organisation-gate";
import { organisationModelKeyStatus } from "@ziffr/core/organisation-model-key";
import { ListPage } from "@/components/page-templates";
import { Card } from "@/components/ui/card";
import { currentActor } from "@/lib/viewer";
import { OrganisationKeyButtons } from "./buttons";

/** Always read fresh: a key just set or removed shows at once. */
export const dynamic = "force-dynamic";

export default async function OrganisationAskZiffrPage() {
  const actor = await currentActor();
  const organisation = await organisationOfWorkspaceId(actor.workspaceId);
  if (!(await organisationAdminScreensOn(organisation.id))) notFound();
  let status;
  try {
    status = await organisationModelKeyStatus({ personId: actor.personId }, organisation.id);
  } catch (e) {
    if (e instanceof Forbidden) notFound();
    throw e;
  }
  const providerName = MODEL_PROVIDERS.anthropic.name;
  return (
    <ListPage title="Ask Ziffr key" sub={`One ${providerName} key for ${organisation.name}. Each Workspace chooses for itself whether to use it.`} keepOnPhone>
      <Card className="gap-3 p-4">
        <h2 className="text-base font-semibold">Organisation key</h2>
        {status.set && !status.openable ? (
          <p role="alert" className="text-sm text-destructive">The key could not be opened. Replace it.</p>
        ) : status.set ? (
          <p className="break-words text-sm">{providerName} key ending …{status.lastFour}, set on {formatDate(status.setAt)}.{status.lastOkAt ? ` Last worked on ${formatDate(status.lastOkAt)}.` : ""}</p>
        ) : (
          <p className="text-sm text-muted-foreground">No key yet.</p>
        )}
        {status.set && status.lastError && <p role="alert" className="text-sm text-destructive">{status.lastError}</p>}
        <p className="text-sm text-muted-foreground">An Owner or Admin of a Workspace chooses <strong>Use my Organisation&apos;s key</strong> in that Workspace&apos;s Ask Ziffr settings. That copies the key into the Workspace, after they have read where its questions go. Changing or removing this key later does not change a Workspace that has copied it. You see no Workspace&apos;s questions or numbers here.</p>
        <OrganisationKeyButtons providerName={providerName} set={status.set} />
      </Card>
    </ListPage>
  );
}
