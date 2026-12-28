// The Marketplace connection (spec 0070, ADR 0018; GLOSSARY: Marketplace, Installation ID): on unless switched off, said at
// the set-up step, and the daily message by which Installations are counted.
// Security: the message holds the Installation ID and this Ziffr's version and nothing else, no header of its own, no
// person, Workspace or count. Only that message carries the ID. The answer's status alone is read. Nothing is sent while
// the connection is off, from a demo-only Installation or CI, or before the Installation is in use. What is shown of it
// goes to Installation Admins only.
import { MARKETPLACE_CONTRACT, MARKETPLACE_INSTALLATIONS_PATH } from "@ziffr/pack/marketplace";
import { db } from "./db";
import { assertFreshInstallationAdmin, assertInstallationAdmin, recordInstallationEvent, serverAdminAddresses, type InstallationActor } from "./installation-admins";
import { installationId } from "./license";
import { marketplaceConfig, marketplaceTransport } from "./marketplace";
import { noteMarketplaceAnswer } from "./marketplace-state";
import { forgetStoredSettings, settingSources, settingsInEffect, settingsInEffectStrict } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";
import { ZIFFR_VERSION } from "./ziffr-version";

/** What the set-up step and the notice say the connection does (spec 0070, decision 3). */
export const MARKETPLACE_CONNECTION_WORDS = "Ziffr gets ready-made Starter Kits from the Marketplace. Once a day it also sends a random number for this server and the Ziffr version, so we can count how many servers run Ziffr. Nothing about your people or numbers is sent.";

/** How long after a try the next message may go: a day, less the few seconds an hourly scheduler is early or late by. */
export const MESSAGE_EVERY_MS = 24 * 60 * 60 * 1000 - 5 * 60 * 1000;

/** How long the message may take before it is given up. */
const MESSAGE_TIMEOUT_MS = 5_000;

const SETTING = "ZIFFR_MARKETPLACE";

type Row = { setup_finished_at: string | null; notice_seen_at: string | null; sent_at: string | null; sent_text: string | null; answered_at: string | null; failed_at: string | null; failure: string | null };

async function row(): Promise<Row> {
  const { data, error } = await db().from("marketplace_connection").select("setup_finished_at, notice_seen_at, sent_at, sent_text, answered_at, failed_at, failure").eq("singleton", true).single();
  if (error || !data) throw new Error("The Marketplace connection's state could not be read.");
  return data as Row;
}

// In use: the set-up step is finished, or it is never shown (the server names the admins) and there is a Workspace
// besides the demo.
async function inUse(state: Row): Promise<boolean> {
  if (state.setup_finished_at) return true;
  if (!serverAdminAddresses().length) return false;
  const { data, error } = await db().from("workspaces").select("id").neq("id", DEMO_WORKSPACE_ID).limit(1);
  return !error && Boolean(data?.length);
}

/**
 * Sends the daily message where one is due; the hourly scheduled jobs call it. Answers whether one was sent. It never
 * throws, and a failure waits for the next day.
 */
export async function sendInstallationMessage(now: Date = new Date()): Promise<boolean> {
  try {
    if (process.env.CI || process.env.ZIFFR_DEMO_ONLY === "1") return false;
    // Strict: if the stored settings cannot be read, an Admin's "off" is unknown, so nothing is sent.
    const settings = await settingsInEffectStrict();
    const { on, url } = marketplaceConfig(settings);
    if (!on || !url || !(await inUse(await row()))) return false;
    const body = JSON.stringify({ installation: await installationId(), ziffr: ZIFFR_VERSION });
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
  /** Set on the server (or by Ziffr Cloud), where the page's switch has no say. */
  fixed: boolean;
  problem: string | null;
  /** Whether the notice is still to be shown, once. */
  noticeDue: boolean;
  installationId: string;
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
  const [settings, state, fixed, id] = await Promise.all([settingsInEffect(), row(), marketplaceSwitchFixed(), installationId()]);
  const { on, problem } = marketplaceConfig(settings);
  return {
    on, fixed, problem, noticeDue: !state.notice_seen_at, installationId: id,
    sentAt: state.sent_at, sentText: state.sent_text, answeredAt: state.answered_at, failedAt: state.failed_at, failure: state.failure,
  };
}

// Saves what the switch shows, unless the server decides; and notes that the Admin has been told.
async function saveSwitch(actor: InstallationActor, connect: boolean, more: { setup_finished_at?: string } = {}): Promise<void> {
  if (typeof connect !== "boolean") throw new Error("Choose on or off.");
  const now = new Date().toISOString();
  if (!(await marketplaceSwitchFixed())) {
    const { error } = await db().from("installation_settings").upsert({ name: SETTING, value: connect ? "on" : "off", sealed: false, set_by: null, updated_by: actor.personId, updated_at: now });
    if (error) throw new Error("The switch could not be saved. Try again.");
    forgetStoredSettings();
    await recordInstallationEvent(actor.personId, "setting.set", SETTING);
  }
  const { error } = await db().from("marketplace_connection").update({ notice_seen_at: now, ...more }).eq("singleton", true);
  if (error) throw new Error("The switch could not be saved. Try again.");
}

/** Finishes the set-up step with what its switch shows; called by the claim, just after it made the actor an Installation Admin. */
export async function finishMarketplaceSetup(actor: InstallationActor, connect: boolean): Promise<void> {
  await assertInstallationAdmin(actor);
  await saveSwitch(actor, connect, { setup_finished_at: new Date().toISOString() });
}

/** The answer to the notice, and the switch of the Marketplace section. Installation Admins only. */
export async function setMarketplaceConnection(actor: InstallationActor, connect: boolean): Promise<void> {
  await assertFreshInstallationAdmin(actor);
  await saveSwitch(actor, connect);
}

/** The line the server's log gets at start while the connection is on, or null. */
export async function marketplaceStartLine(): Promise<string | null> {
  let settings: Record<string, string | undefined> = process.env;
  try {
    settings = await settingsInEffect();
  } catch {
    // The database may not be up yet: the server's own settings decide the line.
  }
  return marketplaceConfig(settings).on && settings.ZIFFR_DEMO_ONLY !== "1"
    ? "The Marketplace connection is on: Starter Kits are fetched from it, and once a day a random number for this server and the Ziffr version are sent. Set ZIFFR_MARKETPLACE=off to turn it off."
    : null;
}
