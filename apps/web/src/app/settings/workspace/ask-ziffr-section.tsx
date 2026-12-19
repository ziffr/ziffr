// Loads what Workspace settings > Ask Ziffr shows (spec 0119, ticket 10; GLOSSARY: Ask Ziffr, Model Key) through core functions that take the
// acting person first: only an Owner or Admin gets a view at all, so a Member's page carries nothing of it. The key is never read.
import type { Actor } from "@ziffr/core/actor";
import { askDialogSettings } from "@ziffr/core/ask-dialog";
import { askUsageLast30Days } from "@ziffr/core/ask-usage";
import { CHAT_PROPOSAL_CAPS } from "@ziffr/core/chat-proposals";
import { featureAccess } from "@ziffr/core/feature-access";
import { MODEL_PROVIDERS } from "@ziffr/core/model-provider";
import { modelKeyStatus } from "@ziffr/core/model-key";
import { getNumberStyle } from "@/lib/data";
import { AskZiffrSection, type AskZiffrView } from "./ask-ziffr";

/** The section for an Owner or Admin, or nothing for anyone else. */
export async function AskZiffr({ actor }: { actor: Actor }) {
  if (actor.role !== "owner" && actor.role !== "admin") return null;
  const status = await modelKeyStatus(actor);
  if (!status.canManage) return null;
  const plan = (await featureAccess(actor, "ask_with_own_key")).value;
  let view: AskZiffrView;
  if (status.set) {
    const dialog = await askDialogSettings(actor);
    view = { kind: "key", providerName: MODEL_PROVIDERS[status.provider].name, organisationKey: status.organisationKey, copiedFromOrganisation: status.copiedFromOrganisation, organisationKeyNewer: status.organisationKeyNewer, lastFour: status.lastFour, setAt: status.setAt, numberStyle: await getNumberStyle(), enabled: status.enabled, memory: dialog?.memory ?? "24h", quality: dialog?.quality ?? "fast", memoryAcknowledged: dialog?.acknowledged ?? false, chatWrites: status.chatWrites, chatCaps: { ...CHAT_PROPOSAL_CAPS }, capPerson: status.capPerson, capWorkspace: status.capWorkspace, usage: await askUsageLast30Days(actor) };
  } else if (plan === false || plan === 0) view = { kind: "no-plan" };
  else view = { kind: "no-key", providerName: MODEL_PROVIDERS.anthropic.name, organisationKey: status.organisationKey };
  return <AskZiffrSection view={view} />;
}
