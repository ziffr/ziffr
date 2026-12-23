// What an assistant may do, in words (spec 0023 and 0089, GLOSSARY: Access Key): shared by the consent screen and the
// Connected assistants page so both say the same thing about a scope.
import type { Scope } from "@ziffr/core/actor";

/** A scope's label. */
export const SCOPE_LABEL: Record<Scope, string> = { "metrics:read": "Read metrics and their values", "values:submit": "Submit values", "metrics:write": "Create metrics", "metrics:edit": "Change metrics", "dashboards:read": "Read dashboards", "decks:read": "Read decks", "decks:send": "Send decks", "dashboards:write": "Build dashboards", "alerts:write": "Manage alerts", "actions:read": "Read your questions and tasks", "actions:write": "Answer questions and tasks for you", "actions:ask": "Ask questions and tasks of other people", "away:write": "Set and clear my Away dates", "values:approve": "Approve values", "view-links:write": "Manage View Links", "usage:read": "Read usage figures", "workflows:write": "Build workflows", "workflows:people": "Name who approves and who is told", "shares:write": "Share and answer access requests", "groups:write": "Manage groups", "people:write": "Invite and remove people", "shares:propose": "Propose sharing a dashboard of yours", "tags:write": "Rename and merge Tags", "feeds:write": "Create, rename and delete Feeds", "workflows:run": "Run Workflows now", "exports:read": "Fetch a Scheduled Export" };
/** What a scope covers, where its label alone does not say. */
export const SCOPE_HINT: Partial<Record<Scope, string>> = { "away:write": "your own dates only; while you are away, what you are asked for goes to your Stand-in; never ticked at first", "actions:ask": "it sends a question or task about a Metric to a person you name, who is told right away, only when you asked for it; never ticked at first", "decks:send": "it prepares a mail of a deck: it is sent when you press Send in Ziffr, or after your spoken yes to an address you approved there; needs Read decks", "decks:read": "slides, numbers and the deck as a file, which holds what you may see and can be passed on", "shares:propose": "it only prepares the sharing, in your Actions: nothing is shared or sent until you confirm it in Ziffr yourself", "metrics:edit": "targets, Target Series, Projections, the Unusual Value check, how values come in and who sends them, for the Metrics you own or edit" };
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

