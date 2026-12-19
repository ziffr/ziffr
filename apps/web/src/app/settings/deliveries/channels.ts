// What the "Your channels" page works out from what the core says (GLOSSARY: Channel, Delivery Preference): which
// channels the person can choose, and what their stored choices add up to. Pure; the core checks every change.
import { CONNECTORS, type ConnectorId } from "@ziffr/core/connectors/index";

/** One channel in the list: `connected` can be chosen, `connect` needs the person to link it, `off` is not set up here. */
export type Channel = { id: Exclude<ConnectorId, "tickets">; state: "connected" | "connect" | "off"; detail: string };

/** A stored Delivery Preference, as the core returns it. */
export type Pref = { kind: string; connector: string };

/** The kinds of message a person chooses a way for. */
export const KINDS = ["reminder", "question", "task", "update"] as const;

/** What the one choice "Send everything to" shows: a channel used for every kind, "" while all follow the team, or
 * "mixed" when the stored choices differ by kind (or requests go by several ways). */
export function everything(mine: Pref[]): ConnectorId | "" | "mixed" {
  if (!mine.length) return "";
  const lists = KINDS.map((k) => mine.filter((p) => p.kind === k).map((p) => p.connector).join());
  const [first] = lists;
  return lists.every((l) => l === first) && first && !first.includes(",") ? (first as ConnectorId) : "mixed";
}

/** The team's default in words, only where one way covers every kind: otherwise a single name would be wrong for some. */
export function teamDefaultLabel(team: Pref[]): string {
  const all = everything(team);
  return all && all !== "mixed" ? `Team default (${CONNECTORS[all].label})` : "Team default";
}

/** What the person has connected, in the facts the core returns for them. */
export type Facts = {
  demo: boolean;
  email: string | null;
  mail: boolean;
  slack: { on: boolean; linked: "code" | "email" | null };
  telegram: { on: boolean; linked: boolean };
  /** null where Teams is not offered here at all. */
  teams: { on: boolean; linked: boolean } | null;
  whatsapp: { on: boolean; linked: boolean };
};

const linking = (on: boolean, linked: boolean): Pick<Channel, "state" | "detail"> =>
  !on ? { state: "off", detail: "Not set up in this workspace" } : linked ? { state: "connected", detail: "Linked to your account" } : { state: "connect", detail: "Link your own account" };

/** The person's channels in the order they are listed. The demo shows every one as an example. */
export function channelList(f: Facts): Channel[] {
  const ids = ["email", "slack", "telegram", "teams", "whatsapp"] as const;
  if (f.demo) return ids.map((id) => ({ id, state: "connected", detail: "An example: the demo sends nothing" }));
  const rows: (Channel | null)[] = [
    { id: "email", state: "connected", detail: f.mail ? f.email ?? "Your email address" : "This Ziffr sends no email: messages stay in the Outbox" },
    { id: "slack", ...(f.slack.on ? { state: "connected" as const, detail: f.slack.linked === "code" ? "Linked to your account" : "Found by your email address" } : linking(false, false)) },
    { id: "telegram", ...linking(f.telegram.on, f.telegram.linked) },
    f.teams && { id: "teams", ...linking(f.teams.on, f.teams.linked) },
    { id: "whatsapp", ...linking(f.whatsapp.on, f.whatsapp.linked) },
  ];
  return rows.filter((r): r is Channel => Boolean(r));
}

/** The line under the setting when a way the person chose for every Workspace is not connected in this one: sending skips it
 * there (the core checks again when it sends), so it says where messages go instead. Null when all of them work here. */
export function notConnectedHere(account: Pref[], usable: ConnectorId[], workspaceName: string, hasTeamDefault: boolean): string | null {
  const missing = [...new Set(account.map((p) => p.connector))].filter((c): c is ConnectorId => c !== "email" && c in CONNECTORS && !usable.includes(c as ConnectorId)).map((c) => CONNECTORS[c].label);
  if (!missing.length) return null;
  return `In ${workspaceName} ${new Intl.ListFormat("en-GB").format(missing)} ${missing.length === 1 ? "is" : "are"} not connected yet, so messages go by ${hasTeamDefault ? "the team’s choice or email" : "email"} there.`;
}
