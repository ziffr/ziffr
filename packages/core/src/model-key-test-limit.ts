// How often a Model Key may be tested (spec 0119, "The key"; GLOSSARY: Model Key). A test is a real call on the owner's own account at the
// provider, so the Test key buttons are limited: one test per 30 seconds and at most 10 an hour for each key, counted in the key's own row so the
// limit holds across servers. Refusals are plain words. Nothing here touches the key.
import { db } from "./db";

const GAP_SECONDS = 30;
const PER_HOUR = 10;

/** The two tables that hold a Model Key and the column naming whose it is. */
type Place = { table: "organisation_model_keys"; column: "organisation_id" } | { table: "workspace_model_keys"; column: "workspace_id" };
/** The target of an Organisation key. */
export const ORGANISATION_KEY_PLACE = (id: string) => ({ place: { table: "organisation_model_keys", column: "organisation_id" } as Place, id });
/** The target of a Workspace key. */
export const WORKSPACE_KEY_PLACE = (id: string) => ({ place: { table: "workspace_model_keys", column: "workspace_id" } as Place, id });

/** Takes one test from the key's allowance, or throws in plain words. The claim is one conditional update, so two presses at once cannot both pass. */
export async function claimKeyTest(target: { place: Place; id: string }, now = new Date()): Promise<void> {
  const { place, id } = target;
  const { data, error } = await db().from(place.table).select("last_test_at, test_window_from, test_count").eq(place.column, id).maybeSingle();
  if (error) throw new Error("The key could not be tested. Try again in a moment.");
  if (!data) return; // No row: the caller says there is no key.
  const last = data.last_test_at ? new Date(String(data.last_test_at)) : null;
  if (last && now.getTime() - last.getTime() < GAP_SECONDS * 1000) throw new Error("The key was only just tested. Wait half a minute, then try again.");
  const from = data.test_window_from ? new Date(String(data.test_window_from)) : null;
  const inWindow = from !== null && now.getTime() - from.getTime() < 3600_000;
  const count = inWindow ? Number(data.test_count) : 0;
  if (count >= PER_HOUR) throw new Error("The key has been tested 10 times in the last hour. Try again later.");
  const patch = { last_test_at: now.toISOString(), test_window_from: (inWindow ? from : now)!.toISOString(), test_count: count + 1 };
  let q = db().from(place.table).update(patch).eq(place.column, id);
  q = last ? q.eq("last_test_at", String(data.last_test_at)) : q.is("last_test_at", null);
  const { data: won, error: writeError } = await q.select(place.column);
  if (writeError) throw new Error("The key could not be tested. Try again in a moment.");
  if (!won?.length) throw new Error("The key was only just tested. Wait half a minute, then try again.");
}
