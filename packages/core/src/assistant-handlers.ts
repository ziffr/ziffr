// The handlers of the changes that may be proposed, by kind (spec 0134; GLOSSARY: Assistant Proposal). Each ticket that adds a change
// adds its own here. A getter, so the modules that use each other can be loaded in any order.
import { deckMailHandler, figuresHandler } from "./assistant-figures";
import { invitationHandler } from "./assistant-invitation";
import { workspaceHandler } from "./assistant-workspace";
import { shareHandler, viewLinkHandler } from "./assistant-share";
import type { AssistantProposalHandler, AssistantProposalKind } from "./assistant-proposals";

/** The handlers in use. */
export const ASSISTANT_PROPOSAL_HANDLERS: Partial<Record<AssistantProposalKind, AssistantProposalHandler<never, unknown>>> = {
  /** A new Workspace by spoken yes. */
  get workspace() { return workspaceHandler as AssistantProposalHandler<never, unknown>; },
  /** Invite by spoken yes; read late, because the handler's module imports this registry back. */
  get invitation() { return invitationHandler as AssistantProposalHandler<never, unknown>; },
  /** Figures by spoken yes. */
  get figures_message() { return figuresHandler as AssistantProposalHandler<never, unknown>; },
  // Without the file maker: the release job passes its own, made with the app's (core draws nothing).
  /** A Deck Mail to a new address. */
  get deck_mail() { return deckMailHandler() as AssistantProposalHandler<never, unknown>; },
  /** A Share by spoken yes. */
  get share() { return shareHandler as AssistantProposalHandler<never, unknown>; },
  /** A View Link by spoken yes, held five minutes. */
  get view_link() { return viewLinkHandler as AssistantProposalHandler<never, unknown>; },
};
