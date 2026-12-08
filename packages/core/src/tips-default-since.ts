// The moment an Installation first had Tips on by default (GLOSSARY: Tip; spec 0091). The default starts only for who
// joined since, so switching it on never mails people who were not told. Holds a time and nothing about any person.
import { db } from "./db";
import { settingsInEffect, type Settings } from "./settings-in-effect";
import { tipsByDefaultForTrials } from "./tips-list";

/** Whether Tips are on by default here and, if so, notes the first time that was so. For each page that says the
 * sentence, before it says it, and for the scheduled job. A failed note is not an error for the page: the moment is then
 * written later, which only leaves more people out of the default. */
export async function noteTipsDefault(settings?: Settings): Promise<boolean> {
  if (!tipsByDefaultForTrials(settings ?? (await settingsInEffect()))) return false;
  const { error } = await db().from("tip_default_since").upsert({ one: true }, { onConflict: "one", ignoreDuplicates: true });
  if (error) console.error("Tips: the start of the default for trials could not be noted.");
  return true;
}
