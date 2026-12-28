// Signals (GLOSSARY: Signal, Marketplace, Favourite Starter Kit; spec 0141): the anonymous word an Installation sends the
// Marketplace when a Starter Kit was installed or (un)marked as a favourite, which is all its counts come from.
// Security: what goes out is the kit's id and the kind of Signal, nothing else: no person, Workspace, server or version,
// and only for a kit the Marketplace itself lists, so the name of a kit of someone's own file never leaves. Nothing is
// sent from the demo, a Practice or Showcase Workspace, while sending is held, while the connection is off or while an
// Installation Admin has switched Signals off. It is sent once, never queued or retried, and never fails or delays the
// person's action.
import { MARKETPLACE_CONTRACT, MARKETPLACE_SIGNALS_PATH, type MarketplaceSignal } from "@ziffr/pack/marketplace";
import type { Actor } from "./actor";
import { db } from "./db";
import { bundledPacks } from "./included-packs";
import { marketplaceConfig, marketplaceTransport } from "./marketplace";
import { wasListedId } from "./marketplace-listed";
import { heldBack } from "./practice";
import { settingsInEffectStrict } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";

/** How long a Signal may take before it is given up. */
export const SIGNAL_TIMEOUT_MS = 4_000;

const KIT_ID = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9][a-z0-9-]{0,59}$/;

/** Whether the settings let Signals go out: on unless an Installation Admin says off (ZIFFR_MARKETPLACE_SIGNALS). */
export const signalsOn = (settings: Record<string, string | undefined>): boolean =>
  !/^(off|0|false|no)$/i.test((settings.ZIFFR_MARKETPLACE_SIGNALS ?? "").trim());

// Whether this id is a kit the Marketplace lists, as far as this server knows: one of Ziffr's own, one a search here
// listed, or one this Workspace installed from it.
async function listedKit(actor: Actor, marketplace: string, kitId: string): Promise<boolean> {
  if (wasListedId(marketplace, kitId) || bundledPacks().has(kitId)) return true;
  const { data } = await db().from("pack_installs").select("id").eq("workspace_id", actor.workspaceId).eq("pack_id", kitId).in("source", ["marketplace", "included"]).limit(1);
  return Boolean(data?.length);
}

/**
 * Sends one Signal about a Starter Kit for what the Actor just did; the caller has checked and done that already.
 * Answers whether it was sent (for tests); it never throws, and callers do not wait for it.
 */
export async function signalKit(actor: Actor, kitId: string, signal: MarketplaceSignal["signal"]): Promise<boolean> {
  try {
    if (actor.workspaceId === DEMO_WORKSPACE_ID || typeof kitId !== "string" || !KIT_ID.test(kitId)) return false;
    // Strict: if the stored settings cannot be read, an Admin's "off" is unknown, so nothing is sent.
    const env = await settingsInEffectStrict();
    const { on, url } = marketplaceConfig(env);
    if (!on || !url || !signalsOn(env)) return false;
    if (await heldBack(actor.workspaceId, "marketplace_signal")) return false;
    // An install was checked by its caller to come from the Marketplace; a favourite may name any id.
    if (signal !== "installed" && !(await listedKit(actor, url.href, kitId))) return false;
    const body = JSON.stringify({ kit: kitId, signal });
    if (Buffer.byteLength(body) > MARKETPLACE_CONTRACT.signalRequestBytes) return false;
    await marketplaceTransport.request(new URL(MARKETPLACE_SIGNALS_PATH, url), { method: "POST", body, maxBytes: 1024, env, deadlineMs: SIGNAL_TIMEOUT_MS, bare: true });
    return true;
  } catch {
    return false;
  }
}
