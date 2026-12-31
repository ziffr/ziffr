// An Update Request (GLOSSARY) proposed by a program or an assistant through an Access Key (spec 0149). It proposes only:
// nothing is stored or sent. The answer is what the request would do and the page where the person looks and sends.
import { assertScope, creatorOf, type KeyActor } from "./actor";
import { previewUpdateRequest, type UpdatePlan, type UpdateTarget } from "./update-requests";

/** The preview, and the path of the page where the person sends it. */
export type UpdateProposal = UpdatePlan & { path: string };

/** Previews the request as the key's creator (scope actions:ask, with metrics:read since it names Metrics and who is
 * asked; dashboards:read for a dashboard). Refused as not found for what the creator may not ask for. */
export async function proposeUpdateRequestWithKey(actor: KeyActor, target: UpdateTarget, freshDays = 1): Promise<UpdateProposal> {
  assertScope(actor, "actions:ask");
  assertScope(actor, "metrics:read");
  if ("dashboardId" in target) assertScope(actor, "dashboards:read");
  const plan = await previewUpdateRequest(creatorOf(actor), target, freshDays);
  const path = "dashboardId" in target ? `/dashboards/${target.dashboardId}?panel=status&ask=today` : `/metrics/${encodeURIComponent("slug" in target ? target.slug : "")}?ask=today`;
  return { ...plan, path };
}
