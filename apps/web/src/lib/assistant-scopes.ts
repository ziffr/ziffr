// What an assistant may do, in words (spec 0023 and 0089, GLOSSARY: Access Key): shared by the consent screen and the
// Connected assistants page so both say the same thing about a scope.
import type { Scope } from "@ziffr/core/actor";

/** A scope's label. */
export const SCOPE_LABEL: Record<Scope, string> = { "metrics:read": "Read metrics and their values", "values:submit": "Submit values", "metrics:write": "Create metrics", "metrics:edit": "Change metrics", "dashboards:read": "Read dashboards", "decks:read": "Read decks", "decks:write": "Build and delete decks", "analyses:write": "Save and delete analyses", "decks:send": "Send decks", "dashboards:write": "Build dashboards", "alerts:write": "Manage alerts", "actions:read": "Read your questions and tasks", "actions:write": "Answer questions and tasks for you", "actions:ask": "Ask questions and tasks of other people", "away:write": "Set and clear my Away dates", "values:approve": "Approve values", "view-links:write": "Manage View Links", "usage:read": "Read usage figures", "workflows:write": "Build workflows", "workflows:people": "Name who approves and who is told", "shares:write": "Share and answer access requests", "groups:write": "Manage groups", "people:write": "Invite and remove people", "shares:propose": "Propose sharing a dashboard of yours", "tags:write": "Rename and merge Tags", "feeds:write": "Create, rename and delete Feeds", "workflows:run": "Run Workflows now", "exports:read": "Fetch a Scheduled Export", "workspaces:create": "Create Workspaces", "people:invite": "Invite people", "shares:confirm": "Share after my yes", "figures:send": "Send figures after my yes", "addresses:new": "Send to new addresses after my yes", "promotions:propose": "Prepare Promotions", "workspace:write": "Change Workspace settings", "kits:offer": "Offer Starter Kits to this Workspace", "feeds:propose": "Propose Feeds" };
/** What a scope covers, where its label alone does not say. */
export const SCOPE_HINT: Partial<Record<Scope, string>> = {
  // Acting after a yes (spec 0134). The one sentence about what remains stands beside the widest tick.
  "workspaces:create": "After your yes, in the chat. An assistant that is tricked could create a Workspace you did not want; you are told by email, and you can delete it.",
  "people:invite": "As Member or Guest only, after your yes. Owners and Admins only.",
  "shares:confirm": "With Members, Guests and Groups of the Workspace, where “Assistants act after a yes” is on.",
  "figures:send": "To people who may already see them.",
  "addresses:new": "Needs one of the sharing or sending permissions too. If an assistant is tricked and nobody stops it within 5 minutes, it can send the figures of up to 10 Metrics per message to up to 5 new addresses a day (a View Link or Deck can carry more) and give up to 20 Shares in the Workspace.",
  "workspace:write": "for everyone in the Workspace; an assistant changes only its name, time, numbers and look, and can make Hierarchies and add and end their items; Owners and Admins only; never ticked at first",
  "decks:write": "makes and changes decks of yours and can delete one for good; it cannot change or delete a deck other people can see; also needs Read dashboards, Read metrics or Read decks for what it copies or reads; a deck it made or changed is mailed only once you send or save it yourself; never ticked at first",
  "analyses:write": "saves, changes and deletes your own saved analyses; an Owner's or Admin's assistant can also add an Analysis Recipe for everyone; never ticked at first",
  "promotions:propose": "it compares two of your Workspaces; you apply the Promotion in Ziffr yourself. Needs Read decks too, in both Workspaces",
  "feeds:propose": "it only proposes a Feed: nothing is made and it never sees a key; you confirm it in Ziffr yourself. Owners and Admins only; never ticked at first",
  "away:write": "your own dates only; while you are away, what you are asked for goes to your Stand-in; never ticked at first", "actions:ask": "it sends a question or task about a Metric to a person you name, who is told right away, only when you asked for it; never ticked at first", "decks:send": "it prepares a mail of a deck: it is sent when you press Send in Ziffr, or after your spoken yes to an address you approved there; needs Read decks", "decks:read": "slides, numbers and the deck as a file, which holds what you may see and can be passed on", "shares:propose": "it only prepares the sharing, in your Actions: nothing is shared or sent until you confirm it in Ziffr yourself", "metrics:edit": "targets, Target Series, Projections, the Unusual Value check, how values come in and who sends them, for the Metrics you own or edit" };
export const READING: Scope[] = ["metrics:read", "dashboards:read"];

/** What a row's choice allows, in plain words. */
export function summary(scopes: Scope[]): string {
  const more = scopes.filter((s) => !READING.includes(s));
  if (!more.length) return "Reads Metrics and dashboards";
  // Reading decks changes nothing either (it is no part of READING, which is ticked at first).
  if (more.length === 1 && more[0] === "decks:read") return "Reads Metrics, dashboards and decks";
  if (more.length === 1 && more[0] === "values:submit") return "Reads and sends values";
  return "Reads and makes changes";
}

