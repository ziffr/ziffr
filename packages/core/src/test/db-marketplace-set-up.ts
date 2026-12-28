// Database tests run on an Installation whose set-up step is finished: nothing is sent to a (stand-in) Marketplace before
// that. A test about the unfinished step sets it back itself.
import { beforeAll } from "vitest";
import { db } from "../db";

beforeAll(async () => {
  await db().from("marketplace_connection").update({ setup_finished_at: new Date().toISOString() }).eq("singleton", true).is("setup_finished_at", null);
});
