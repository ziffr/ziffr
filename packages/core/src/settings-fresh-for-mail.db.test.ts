// Installation Settings (spec 0083): mail is sent through the server saved last, not through the one a few seconds'
// cache still holds (fresh-install test, run 46870835826: a Prompt email left through the environment's server about two
// seconds after the page saved another).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { forgetStoredSettings, settingsInEffect, settingsInEffectFresh } from "./settings-in-effect";

let saved: Record<string, unknown>[] = [];
const ENV = { ZIFFR_SITE_URL: "http://localhost:3000" };

beforeAll(async () => {
  saved = (await db().from("installation_settings").select("*").eq("name", "ZIFFR_MAIL_FROM")).data ?? [];
});

afterAll(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_MAIL_FROM");
  if (saved.length) await db().from("installation_settings").upsert(saved);
  forgetStoredSettings();
});

describe("settings read for sending mail", () => {
  it("see a change another process or bundle saved a moment ago, though the cache still holds the old value", async () => {
    const save = (value: string) => db().from("installation_settings").upsert({ name: "ZIFFR_MAIL_FROM", value, sealed: false, set_by: null });
    await save("Ziffr <old@example.test>");
    forgetStoredSettings();
    expect((await settingsInEffect(ENV)).ZIFFR_MAIL_FROM).toBe("Ziffr <old@example.test>"); // warms the cache
    await save("Ziffr <new@example.test>"); // the page saved, in a copy of the code that has its own memory
    expect((await settingsInEffect(ENV)).ZIFFR_MAIL_FROM).toBe("Ziffr <old@example.test>"); // the cache, as designed
    expect((await settingsInEffectFresh(ENV)).ZIFFR_MAIL_FROM).toBe("Ziffr <new@example.test>");
  });
});
