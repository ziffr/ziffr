// The Showcase switch (GLOSSARY: Showcase; spec 0098): the Installation setting and the refusal that the Runner and the Showcase
// Visit share. Kept apart from the Runner so the web app's visit code does not pull in the Runner and the Showcase kit.
import { Forbidden } from "./actor";
import { db } from "./db";

/** A refusal of the Runner or of a Showcase Visit, in words for the person. */
export class ShowcaseRefused extends Forbidden {
  constructor(message: string) {
    super(message);
    this.name = "ShowcaseRefused";
  }
}

/** Whether Showcases are switched on for this Installation (installation_settings ZIFFR_SHOWCASES, off unless "true", "1" or
 * "yes"): read as ZIFFR_OFFERS is. A read that fails is an error, never "yes". */
export async function showcasesAreOn(): Promise<boolean> {
  return settingIsOn("ZIFFR_SHOWCASES");
}

/** An Installation setting that is on only for "true", "1" or "yes"; a failed read is an error, never "yes". */
async function settingIsOn(name: string): Promise<boolean> {
  const read = await db().from("installation_settings").select("value").eq("name", name).maybeSingle();
  if (read.error) throw new Error("The Installation could not be read.");
  const text = String(read.data?.value ?? "").trim().toLowerCase();
  return text === "true" || text === "1" || text === "yes";
}

/** Whether the Showcase service's admin API answers (installation_settings ZIFFR_SHOWCASE_API, off unless "true", "1" or "yes"),
 * and only where Showcases are on too, so no Installation exposes it by accident (spec 0101 decision 12). A read that fails is an error, never "yes". */
export async function showcaseApiIsOn(): Promise<boolean> {
  return (await showcasesAreOn()) && (await settingIsOn("ZIFFR_SHOWCASE_API"));
}

/** Whether a CI workflow may exchange its GitHub token for a short Showcase Key (installation_settings ZIFFR_SHOWCASE_OIDC, off unless
 * "true", "1" or "yes"), and only where the API is on too. On means this Installation may make the one outbound call that fetches
 * GitHub's public signing keys (spec 0102 decision 37); a self-hosted Installation that wants no outbound call leaves it off. */
export async function showcaseOidcIsOn(): Promise<boolean> {
  return (await showcaseApiIsOn()) && (await settingIsOn("ZIFFR_SHOWCASE_OIDC"));
}

/** The words for what a Showcase-only Installation refuses to send or to call (spec 0101 decision 30, ADR 0021). */
export const SHOWCASE_ONLY_REFUSED = "This Ziffr holds Showcases only: nothing is sent from it and nothing outside is called.";

/** Whether this Installation holds Showcases and nothing else (`ZIFFR_SHOWCASE_ONLY` is "1", "true" or "yes"). Read from the
 * server's environment, like ZIFFR_DEMO_ONLY, and never from the database: it is synchronous, a Workspace cannot write
 * it, and a lock that must hold on every way out cannot depend on a read that could fail open. Absent or anything else is off. */
export function showcaseOnly(env: Record<string, string | undefined> = process.env): boolean {
  return ["1", "true", "yes"].includes(String(env.ZIFFR_SHOWCASE_ONLY ?? "").trim().toLowerCase());
}

/** Refuses a way out of the Installation (a send, or a call to an address outside) where it holds Showcases only. Every
 * function that calls out asks this first (the test `showcase-only-ways-out.test.ts` lists them). */
export function refuseWayOutInShowcaseOnly(env: Record<string, string | undefined> = process.env): void {
  if (showcaseOnly(env)) throw new ShowcaseRefused(SHOWCASE_ONLY_REFUSED);
}

/** Refuses a new Workspace, trial or sign-up where the Installation holds Showcases only, unless the Showcase Runner makes it
 * (`byRunner`: its Workspaces carry the Showcase mark). */
export function refuseNewWorkspaceInShowcaseOnly(byRunner = false, env: Record<string, string | undefined> = process.env): void {
  if (!byRunner && showcaseOnly(env)) throw new ShowcaseRefused("This Ziffr holds Showcases only and takes no new Workspaces, trials or sign-ups.");
}
