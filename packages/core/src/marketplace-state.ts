// What the Marketplace connection last did (spec 0070; GLOSSARY: Marketplace): the one row Installation Settings read.
// Security: it holds times and a failure in Ziffr's words, never anything the Marketplace wrote.
import { db } from "./db";

/** Notes that the Marketplace answered (`null`) or failed, for Installation Settings. Never fails the request it follows. */
export async function noteMarketplaceAnswer(failure: string | null): Promise<void> {
  try {
    const now = new Date().toISOString();
    await db().from("marketplace_connection").update(failure === null ? { answered_at: now } : { failed_at: now, failure }).eq("singleton", true);
  } catch {
    // Only a note.
  }
}
