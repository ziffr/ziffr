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
  const { data, error } = await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASES").maybeSingle();
  if (error) throw new Error("The Installation could not be read.");
  return ["true", "1", "yes"].includes(String(data?.value ?? "").trim().toLowerCase());
}
