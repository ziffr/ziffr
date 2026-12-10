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
