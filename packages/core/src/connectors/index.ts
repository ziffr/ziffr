// The registered Connections (GLOSSARY: Connection). Email is real once mail is set up (spec 0004, ../mail.ts), Slack
// once a workspace connects it (spec 0007, ../slack-send.ts), Telegram once a workspace turns it on and a person
// connects their own (spec 0016, ../telegram-send.ts), Teams once a Workspace connects its organisation (spec 0076,
// ../teams-send.ts), WhatsApp once it connects its own number (../whatsapp-send.ts). The ticket system is simulated:
// its Deliveries are recorded in the Outbox, nothing leaves, and it is no longer a choice in a Delivery Preference.
import { email } from "./email";
import { slack } from "./slack";
import { teams } from "./teams";
import { telegram } from "./telegram";
import { tickets } from "./tickets";
import { whatsapp } from "./whatsapp";
import type { Connector, ConnectorId } from "./types";

/** Every registered Connector by id. */
export const CONNECTORS: Record<ConnectorId, Connector> = { slack, email, teams, telegram, whatsapp, tickets };
/** The ids of the registered Connections. */
export const CONNECTOR_IDS = Object.keys(CONNECTORS) as ConnectorId[];
export * from "./types";

/** The Connections a Delivery Preference may name. The ticket system sends nothing, so nobody can choose it. */
export const CHOOSABLE_CONNECTOR_IDS = CONNECTOR_IDS.filter((c) => c !== "tickets");

/** Whether a stored preference still counts: a ticket system choice made earlier reads as not set. */
export const choosable = (connector: unknown): boolean => (CHOOSABLE_CONNECTOR_IDS as unknown[]).includes(connector);
