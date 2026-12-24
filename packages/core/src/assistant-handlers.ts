// The handlers of the changes that may be proposed, by kind (spec 0134; GLOSSARY: Assistant Proposal). Each ticket that adds a change
// adds its own here. A getter, so the modules that use each other can be loaded in any order.
import { invitationHandler } from "./assistant-invitation";
import type { AssistantProposalHandler, AssistantProposalKind } from "./assistant-proposals";

/** The handlers in use. */
export const ASSISTANT_PROPOSAL_HANDLERS: Partial<Record<AssistantProposalKind, AssistantProposalHandler<never, unknown>>> = {
  /** Invite by spoken yes; read late, because the handler's module imports this registry back. */
  get invitation() { return invitationHandler as AssistantProposalHandler<never, unknown>; },
};
