// The update notice of a self-hosted Installation (GLOSSARY: Update Notice, Installation, Installation Settings). The server
// asks GitHub for the newest released Ziffr at most once a day. GitHub sees this server's
// IP address, as with any request; no Ziffr address, version or data is sent. Never on hosted Ziffr, never
// on a build that is not a release, and not at all where the Installation Setting ZIFFR_UPDATE_CHECK says "false". A failure is silent.
import { hostedByCloud } from "./installation-days";
import { isInstallationAdmin, type InstallationActor } from "./installation-admins";
import { settingsInEffectStrict } from "./settings-in-effect";
import { showcaseOnly } from "./showcase-switch";

/** The one address contacted. It answers with a redirect to the newest release's page, whose address ends in its version. */
export const LATEST_RELEASE_URL = "https://github.com/ziffr/ziffr/releases/latest";

/** The setting that switches the check off ("false"). On by default. */
export const UPDATE_CHECK_SETTING = "ZIFFR_UPDATE_CHECK";

const DAY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 3_000;
const DOWNLOAD = "https://github.com/ziffr/ziffr/releases/latest/download";

/** How this Installation was installed, which decides the command that updates it. */
export type InstallKind = "server" | "developer" | "partner-starter";

/** What a signed-in person is told. The command and where to run it are there for an Installation Admin only. */
export type UpdateNotice = { latest: string; running: string; notesUrl: string; admin: { command: string; where: string } | null };

/** Whether these settings leave the check on. Pure, so the settings page can ask it. */
export const updateCheckChosenOn = (settings: Record<string, string | undefined>): boolean => settings[UPDATE_CHECK_SETTING]?.trim().toLowerCase() !== "false";

const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

/** True when release `a` is newer than release `b`. Both are plain "1.2.3". */
export function isNewerRelease(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** The version in a release page's address, or null for anything that is not exactly Ziffr's own with a plain version. */
export function releaseInAddress(address: string | null): string | null {
  const version = address?.match(/^https:\/\/github\.com\/ziffr\/ziffr\/releases\/tag\/v(.{1,20})$/)?.[1];
  return version && VERSION.test(version) ? version : null;
}

/** How to update an Installation of this kind (`ZIFFR_INSTALL_KIND`, written by the developer stack and by a partner starter). */
export function updateCommand(kind: string | undefined): { kind: InstallKind; command: string; where: string } {
  if (kind === "developer") return { kind, command: `curl -fsSLO ${DOWNLOAD}/dev-stack.sh && sh dev-stack.sh`, where: "It backs up first. Your data is kept." };
  if (kind === "partner-starter") return { kind, command: "./update", where: "Run it in the starter's folder, after a backup (see the starter's README)." };
  return { kind: "server", command: `curl -fsSLO ${DOWNLOAD}/update.sh && sh update.sh`, where: "Run it in the folder that holds compose.yml. It backs up first." };
}

type Cache = { at: number; latest: string | null; pending?: Promise<void> };
const store = globalThis as { ziffrLatestRelease?: Cache };

/** Forgets what was asked, for tests. */
export function forgetLatestRelease(): void {
  delete store.ziffrLatestRelease;
}

/** The newest release as last heard, asking again when a day has passed. It never waits for GitHub: a page shows what is known,
 * and `refreshed` settles when the question in flight is answered. A failure keeps the last answer and counts as that day's question. */
export function latestRelease(ask: typeof fetch = fetch, now = Date.now()): { latest: string | null; refreshed: Promise<void> } {
  const cache = (store.ziffrLatestRelease ??= { at: -Infinity, latest: null });
  if (!cache.pending && now - cache.at >= DAY_MS) {
    cache.at = now;
    cache.pending = (async () => {
      try {
        const answer = await ask(LATEST_RELEASE_URL, { method: "HEAD", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
        cache.latest = releaseInAddress(answer.headers.get("location")) ?? cache.latest;
      } catch {
        // Offline, blocked or slow: nobody is told anything.
      } finally {
        cache.pending = undefined;
      }
    })();
  }
  return { latest: cache.latest, refreshed: cache.pending ?? Promise.resolve() };
}

/** The newer release this Installation could move to, or null: hosted Ziffr, not a release build, switched off, or nothing newer. */
export async function availableUpdate(env: Record<string, string | undefined> = process.env, ask: typeof fetch = fetch): Promise<{ latest: string; running: string } | null> {
  const running = env.ZIFFR_VERSION?.trim();
  if (!running || !VERSION.test(running)) return null;
  // A Showcase-only Installation calls nothing outside (spec 0101).
  if (showcaseOnly(env)) return null;
  try {
    // Strict: when the switch cannot be read it may be off, so GitHub is not asked.
    if (hostedByCloud(env) || !updateCheckChosenOn(await settingsInEffectStrict(env))) return null;
  } catch {
    return null;
  }
  const { latest } = latestRelease(ask);
  return latest && isNewerRelease(latest, running) ? { latest, running } : null;
}

/** What this signed-in person is told about a newer release, or null. Every signed-in person learns that there is one; only an
 * Installation Admin gets the command. Nothing of any Workspace is read. */
export async function updateNotice(actor: InstallationActor, env: Record<string, string | undefined> = process.env, ask: typeof fetch = fetch): Promise<UpdateNotice | null> {
  if (!actor?.personId) return null;
  const update = await availableUpdate(env, ask);
  if (!update) return null;
  const { command, where } = updateCommand(env.ZIFFR_INSTALL_KIND?.trim());
  const admin = await isInstallationAdmin(actor);
  return { ...update, notesUrl: `https://github.com/ziffr/ziffr/releases/tag/v${update.latest}`, admin: admin ? { command, where } : null };
}
