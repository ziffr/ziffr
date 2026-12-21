// Where a Prompt can reach a person (GLOSSARY: Prompt, Connection): reads what the pure decision (prompt-route.ts)
// needs, for the one place a Prompt's Delivery is made (deliveries.ts) and for the Metric page's preview.
import { db } from "./db";
import { addressIn, inboundEnabled, initialMailState } from "./mail";
import { slackSends } from "./slack-send";
import { slackBot } from "./slack-connection";
import { slackUserFor } from "./slack-people";
import { telegramSends } from "./telegram-send";
import { telegramChatOf } from "./telegram-people";
import { whatsAppSends } from "./whatsapp-send";
import { whatsAppLinkOf } from "./whatsapp-people";
import { teamsSends } from "./teams-send";
import { teamsAccountFor } from "./teams-people";
import { settingsInEffect } from "./settings-in-effect";
import { allowedWays, PROMPT_WAYS, routePrompts, type PromptWay, type Reach, type Route } from "./prompt-route";
import type { SourceId } from "./types";

/** Whether an email asking for a reply is answered in Ziffr: inbound mail is set up, or mail is only simulated here. */
export async function mailRepliesReturn(workspaceId: string): Promise<boolean> {
  const settings = await settingsInEffect();
  return initialMailState("email", workspaceId, settings) === "outbox" || inboundEnabled(settings);
}

/** Where this person can be reached now: Slack when the workspace sends on Slack and they are linked, Teams when the
 * Workspace is connected and their account is known, Telegram when it is on and they connected, WhatsApp when the Workspace really sends by it and they linked (it is only ever used where chosen), email always (a person without a usable address fails with its own reason when sent). Nothing about the account is returned.
 * With `resolve`, a person not linked yet is looked up on Slack or Teams by their address, as sending would (a network
 * call, so only where a Prompt is really being made; a service that cannot be asked now counts as reachable, the send
 * retries). `ask` narrows which of the two is asked. */
export async function reachOf(workspaceId: string, personId: string, resolve = false, ask: { slack: boolean; teams: boolean } = { slack: true, teams: true }): Promise<Reach> {
  const [slackOn, teamsOn, telegramOn, whatsAppOn, address] = await Promise.all([slackSends(workspaceId), teamsSends(workspaceId), telegramSends(workspaceId), whatsAppSends(workspaceId), addressIn(workspaceId, personId)]);
  const linked = (table: "slack_links" | "teams_links") => db().from(table).select("person_id").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle().then((r) => Boolean(r.data));
  const [slackLink, teamsLink, telegramLink, whatsAppLink] = await Promise.all([
    slackOn ? linked("slack_links") : false,
    teamsOn ? linked("teams_links") : false,
    telegramOn ? telegramChatOf(workspaceId, personId) : null,
    whatsAppOn ? whatsAppLinkOf(workspaceId, personId) : null,
  ]);
  let slack = slackLink;
  if (slackOn && !slack && resolve && ask.slack && address) {
    const bot = await slackBot(workspaceId);
    slack = bot ? await slackUserFor(bot, personId).then((m) => m.userId !== null, () => true) : false;
  }
  // Asked without an address here too: a member is found by the one they proved by signing in.
  const teams = teamsLink || (teamsOn && resolve && ask.teams && (await teamsAccountFor(workspaceId, personId).then((m) => m.userId !== null, () => true)));
  return { slack, teams, telegram: Boolean(telegramLink), email: true, whatsapp: Boolean(whatsAppLink) };
}

/** The decision for one person and Metric: every way the Prompt goes by, in the person's order (`routes`; `route` is the
 * first, or none), with what it was made from (for a stored reason). With `resolve`, Slack or Teams is asked about a
 * person not linked yet only when it could change the outcome: the Metric accepts that way, and it is named in their
 * list or their own ways did not already decide it. In the fixed order Teams is not asked once Slack reaches them. */
export async function planPrompt(workspaceId: string, personId: string, accepts: readonly SourceId[], chosen: string | readonly string[], resolve = false): Promise<{ route: Route; routes: Extract<Route, { via: PromptWay }>[]; mailReplies: boolean; reach: Reach }> {
  const list = typeof chosen === "string" ? [chosen] : chosen;
  const [mailReplies, first] = await Promise.all([mailRepliesReturn(workspaceId), reachOf(workspaceId, personId)]);
  let reach = first;
  let routes = routePrompts({ chosen: list, accepts, mailReplies, reach });
  for (const way of ["slack", "teams"] as const) {
    const decided = routes.some((r) => r.chosen) || (way === "teams" && routes.some((r) => r.via === "slack"));
    if (!resolve || !allowedWays(accepts, mailReplies)[way] || reach[way] || (!list.includes(way) && decided)) continue;
    reach = { ...reach, [way]: (await reachOf(workspaceId, personId, true, { slack: way === "slack", teams: way === "teams" }))[way] };
    routes = routePrompts({ chosen: list, accepts, mailReplies, reach });
  }
  return { route: routes[0] ?? { via: null }, routes, mailReplies, reach };
}

/** Where each way keeps who stopped it. */
const STOPS = { email: "email_opt_outs", slack: "slack_opt_outs", teams: "teams_opt_outs", telegram: "telegram_opt_outs", whatsapp: "whatsapp_opt_outs" } as const;

/** The ways each of these people stopped requests for numbers by, in this Workspace; someone who stopped none has no
 * entry. Checks no Actor: the caller decides who may be told. */
export async function stoppedWays(workspaceId: string, personIds: readonly string[]): Promise<Map<string, Set<PromptWay>>> {
  const out = new Map<string, Set<PromptWay>>();
  if (!personIds.length) return out;
  await Promise.all(PROMPT_WAYS.map(async (way) => {
    const { data, error } = await db().from(STOPS[way]).select("person_id").eq("workspace_id", workspaceId).in("person_id", [...personIds]);
    if (error) throw new Error("Who stopped these messages could not be read.");
    for (const r of data ?? []) out.set(r.person_id as string, (out.get(r.person_id as string) ?? new Set<PromptWay>()).add(way));
  }));
  return out;
}

/** The ways a request for a Metric with these Sources really reaches a person who chose `chosen` (the planned ways less
 * those they stopped), and the ways they stopped. Checks no Actor, and asks no provider. */
export async function openWays(workspaceId: string, personId: string, accepts: readonly SourceId[], chosen: readonly string[]): Promise<{ open: PromptWay[]; stopped: Set<PromptWay> }> {
  const [plan, stops] = await Promise.all([planPrompt(workspaceId, personId, accepts, chosen), stoppedWays(workspaceId, [personId])]);
  const stopped = stops.get(personId) ?? new Set<PromptWay>();
  return { open: plan.routes.map((r) => r.via).filter((w) => !stopped.has(w)), stopped };
}
