// Database tests run on an Installation whose set-up step is finished: nothing is sent to a (stand-in) Marketplace before
// that. A test about the unfinished step sets it back itself.
// The core is imported inside the hook, never at the top: a module a setup file loads stays cached, and a test file's own
// `vi.mock` of anything it imports would then not apply. By the time the hook runs, those mocks are registered.
import { beforeAll } from "vitest";

beforeAll(async () => {
  const { db } = await import("../db");
  await db().from("marketplace_connection").update({ setup_finished_at: new Date().toISOString() }).eq("singleton", true).is("setup_finished_at", null);
});
