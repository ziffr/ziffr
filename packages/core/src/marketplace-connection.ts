// The Marketplace connection (spec 0070, ADR 0018; GLOSSARY: Marketplace, Count Number): on unless switched off, said at
// the set-up step, and the daily message by which Installations are counted.
// Security: the message holds a Count Number and this Ziffr's version and nothing else, no header of its own, no
// person, Workspace or count. The Count Number is derived one-way from the Installation ID with a random key that never
// leaves this server, so whoever knows the ID (a License names it) cannot tell which count is its own. The answer's status alone is read. Nothing is sent while
// the connection is off, from a demo-only Installation or CI, or before set-up is finished (marketplace-set-up.ts). What is shown of it
// goes to Installation Admins only.
import { createHmac } from "node:crypto";
import { MARKETPLACE_CONTRACT, MARKETPLACE_INSTALLATIONS_PATH } from "@ziffr/pack/marketplace";
import { db } from "./db";
import { assertFreshInstallationAdmin, assertInstallationAdmin, recordInstallationEvent, serverAdminAddresses, type InstallationActor } from "./installation-admins";
import { installationId } from "./license";
import { marketplaceChoice, marketplaceSettings, marketplaceConfig, marketplaceTransport } from "./marketplace";
import { marketplaceSetUpFinished } from "./marketplace-set-up";
import { noteMarketplaceAnswer } from "./marketplace-state";
import { forgetStoredSettings, settingSources } from "./settings-in-effect";
import { ZIFFR_VERSION } from "./ziffr-version";

/** What the set-up step and the notice say the connection does (spec 0070, decision 3). */
export const MARKETPLACE_CONNECTION_WORDS = "Ziffr gets ready-made Starter Kits from the Marketplace. Once a day it also sends a random number for this server and the Ziffr version, so we can count how many servers run Ziffr. Nothing about your people or numbers is sent.";

/** How long after a try the next message may go: a day, less the few seconds an hourly scheduler is early or late by. */
export const MESSAGE_EVERY_MS = 24 * 60 * 60 * 1000 - 5 * 60 * 1000;

/** How long the message may take before it is given up. */
const MESSAGE_TIMEOUT_MS = 5_000;

const SETTING = "ZIFFR_MARKETPLACE";

type Row = { count_key: string; setup_finished_at: string | null; notice_seen_at: string | null; sent_at: string | null; sent_text: string | null; answered_at: string | null; failed_at: string | null; failure: string | null };

async function row(): Promise<Row> {
  const { data, error } = await db().from("marketplace_connection").select("count_key, setup_finished_at, notice_seen_at, sent_at, sent_text, answered_at, failed_at, failure").eq("singleton", true).single();
  if (error || !data) throw new Error("The Marketplace connection's state could not be read.");
  return data as Row;
}

/** The Count Number: the Installation ID through a keyed one-way function, written in the shape of a random UUID. The
 * same for one Installation every day, and of use for counting only. */
export function countNumber(installation: string, key: string): string {
  const h = createHmac("sha256", key).update(`ziffr-marketplace-count:${installation}`).digest();
  h[6] = (h[6] & 0x0f) | 0x40;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

/**
 * Sends the daily message where one is due; the hourly scheduled jobs call it. Answers whether one was sent. It never
 * throws, and a failure waits for the next day.
 */
export async function sendInstallationMessage(now: Date = new Date()): Promise<boolean> {
  try {
    if (process.env.CI || process.env.ZIFFR_DEMO_ONLY === "1") return false;
    // Off until set-up is finished, and where the stored settings cannot be read.
    const settings = await marketplaceSettings();
    const { on, url } = marketplaceConfig(settings);
    if (!on || !url) return false;
    const body = JSON.stringify({ installation: countNumber(await installationId(), (await row()).count_key), ziffr: ZIFFR_VERSION });
    if (Buffer.byteLength(body) > MARKETPLACE_CONTRACT.installationRequestBytes) return false;
    // Claimed in one statement before sending: of two runs at once, one finds the day taken.
    const { data: claimed, error } = await db().from("marketplace_connection").update({ tried_at: now.toISOString() })
      .eq("singleton", true).lt("tried_at", new Date(now.getTime() - MESSAGE_EVERY_MS).toISOString()).select("singleton");
    if (error || !claimed?.length) return false;
    let status = 0;
    try {
      status = (await marketplaceTransport.request(new URL(MARKETPLACE_INSTALLATIONS_PATH, url), { method: "POST", body, maxBytes: 1024, env: settings, deadlineMs: MESSAGE_TIMEOUT_MS, bare: true })).status;
    } catch {
      await noteMarketplaceAnswer("It could not be reached.");
      return false;
    }
    if (status < 200 || status >= 300) {
      await noteMarketplaceAnswer(`It answered ${status}.`);
      return false;
    }
    await db().from("marketplace_connection").update({ sent_at: now.toISOString(), sent_text: body }).eq("singleton", true);
    await noteMarketplaceAnswer(null);
    return true;
  } catch {
    return false;
  }
}

/** What an Installation Admin sees of the connection. */
export type MarketplaceConnectionView = {
  on: boolean;
  /** On, but nothing is sent yet: the set-up step is not finished. */
  waiting: boolean;
  /** Set on the server (or by Ziffr Cloud), where the page's switch has no say. */
  fixed: boolean;
  problem: string | null;
  /** Whether the notice is still to be shown, once. */
  noticeDue: boolean;
  /** The number the daily message carries. */
  countNumber: string;
  sentAt: string | null;
  sentText: string | null;
  answeredAt: string | null;
  failedAt: string | null;
  failure: string | null;
};

/** Whether the server itself says on or off, so no switch on a page changes it. */
export async function marketplaceSwitchFixed(): Promise<boolean> {
  const source = (await settingSources())[SETTING];
  return source === "server" || source === "cloud";
}

/** The connection's state, for Installation Admins only. */
export async function marketplaceConnectionView(actor: InstallationActor): Promise<MarketplaceConnectionView> {
  await assertInstallationAdmin(actor);
  const [choice, state, fixed, id, finished] = await Promise.all([marketplaceChoice(), row(), marketplaceSwitchFixed(), installationId(), marketplaceSetUpFinished()]);
  const config = marketplaceConfig(choice);
  // Where the set-up step's choice could not be saved, the connection is shown as it is: off until an Admin chooses.
  const on = config.on && (finished || fixed || serverAdminAddresses().length > 0);
  return {
    on, waiting: on && !finished, fixed, problem: config.problem, noticeDue: !state.notice_seen_at, countNumber: countNumber(id, state.count_key),
    sentAt: state.sent_at, sentText: state.sent_text, answeredAt: state.answered_at, failedAt: state.failed_at, failure: state.failure,
  };
}

// Saves what the switch shows, unless the server decides; and notes that the Admin has been told. The choice is saved
// first: should it fail, set-up stays unfinished and nothing is sent.
async function saveSwitch(actor: InstallationActor, connect: boolean, more: { setup_finished_at?: string } = {}): Promise<void> {
  if (typeof connect !== "boolean") throw new Error("Choose on or off.");
  const now = new Date().toISOString();
  if (!(await marketplaceSwitchFixed())) {
    const { error } = await db().from("installation_settings").upsert({ name: SETTING, value: connect ? "on" : "off", sealed: false, set_by: null, updated_by: actor.personId, updated_at: now });
    if (error) throw new Error(NOT_SAVED);
    forgetStoredSettings();
    await recordInstallationEvent(actor.personId, "setting.set", SETTING);
  }
  try {
    await noteConnection({ notice_seen_at: now, ...more });
  } catch {
    throw new NotNoted(NOT_SAVED);
  }
}

// The second write failed: the switch itself, where the page decides it, is saved already.
class NotNoted extends Error {}

const NOT_SAVED = "The switch could not be saved. Try again.";

async function noteConnection(values: { notice_seen_at: string; setup_finished_at?: string }): Promise<void> {
  const { error } = await db().from("marketplace_connection").update(values).eq("singleton", true);
  if (error) throw new Error(NOT_SAVED);
}

/** Finishes the set-up step with what its switch shows; called by the claim, just after it made the actor an Installation Admin. */
export async function finishMarketplaceSetup(actor: InstallationActor, connect: boolean): Promise<void> {
  await assertInstallationAdmin(actor);
  try {
    await saveSwitch(actor, connect, { setup_finished_at: new Date().toISOString() });
  } catch (e) {
    // A choice saved on the page counts as finished set-up (marketplace-set-up.ts), so it applies already.
    const kept = e instanceof NotNoted && !(await marketplaceSwitchFixed());
    throw new Error(`You run this Installation now, but ${kept
      ? "Ziffr could not note that set-up is finished. Your Marketplace choice is saved and applies."
      : "the Marketplace switch could not be saved. The connection stays off until you choose under Feature access."}`);
  }
}

/** The answer to the notice that changes nothing ("Keep it on", "Keep it off", "OK"): records that it was seen and never
 * writes the setting. Where the server decides, this is also the only answer set-up can be finished by. */
export async function noteMarketplaceNotice(actor: InstallationActor): Promise<void> {
  await assertInstallationAdmin(actor);
  const now = new Date().toISOString();
  await noteConnection({ notice_seen_at: now, ...((await marketplaceSwitchFixed()) ? { setup_finished_at: now } : {}) });
}

/** The notice's other answer and the switch of the Marketplace section. Installation Admins only. */
export async function setMarketplaceConnection(actor: InstallationActor, connect: boolean): Promise<void> {
  await assertFreshInstallationAdmin(actor);
  await saveSwitch(actor, connect);
}

/** The line the server's log gets at start while the connection is on, or null. */
export async function marketplaceStartLine(): Promise<string | null> {
  const settings = await marketplaceChoice();
  return marketplaceConfig(settings).on && settings.ZIFFR_DEMO_ONLY !== "1"
    ? "The Marketplace connection is on: Starter Kits are fetched from it, and once a day a random number for this server and the Ziffr version are sent after set-up is finished. Set ZIFFR_MARKETPLACE=off to turn it off."
    : null;
}
