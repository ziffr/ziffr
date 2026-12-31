// The migration that unticks value.recorded on Workspace Webhooks from before it was sent (GLOSSARY: Webhook; spec 0148).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createPersonalWebhook, setPersonalWebhooksAllowed } from "./personal-webhooks";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";
import { createWebhook } from "./webhooks";

const sql = readFileSync(new URL("../../../supabase/migrations/20271291200000_webhook_value_recorded_off.sql", import.meta.url), "utf8");

describe("the migration for a tick that was never sent", () => {
  it("unticks value.recorded on a Workspace Webhook only, and keeps its other events", async () => {
    process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 7).toString("base64");
    const w = await workspace("Old ticks");
    try {
      const sara = await w.person("owner");
      const a = w.actor(sara);
      await setPersonalWebhooksAllowed(a, true);
      const shared = await createWebhook(a, { name: "Ops", url: "https://example.com/a", events: ["value.recorded", "action.done"] });
      const mine = await createPersonalWebhook(a, { name: "Mine", url: "https://example.com/b", events: ["value.recorded"] });
      const container = process.env.ZIFFR_TEST_DB_CONTAINER ?? "supabase_db_ziffr";
      execFileSync("docker", ["exec", "-i", container, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "--single-transaction"], { input: sql });
      const events = async (id: string) => (await db().from("webhooks").select("events").eq("id", id).single()).data?.events;
      expect(await events(shared.id)).toEqual(["action.done"]);
      expect(await events(mine.id)).toEqual(["value.recorded"]);
    } finally {
      await w.cleanup();
    }
  });
});
