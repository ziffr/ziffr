// The Marketplace connection against the database (spec 0070): the daily message goes only while the connection is on
// and the Installation in use, holds two fields, once a day, and never fails the job.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { marketplaceTransport } from "./marketplace";
import { sendInstallationMessage } from "./marketplace-connection";
import { forgetStoredSettings } from "./settings-in-effect";

const real = marketplaceTransport.request;
const env = { ...process.env };
let sent: { url: string; body?: string; bare?: boolean }[] = [];
let status = 200;

beforeEach(async () => {
  sent = [];
  status = 200;
  delete process.env.CI;
  delete process.env.ZIFFR_DEMO_ONLY;
  process.env.ZIFFR_MARKETPLACE = "on";
  process.env.ZIFFR_MARKETPLACE_URL = "https://market.example.com";
  marketplaceTransport.request = async (url, init) => {
    sent.push({ url: url.href, body: init.body, bare: init.bare });
    return { status, body: "not even JSON", headers: {} } as never;
  };
  forgetStoredSettings();
  await db().from("marketplace_connection").update({ setup_finished_at: new Date().toISOString(), tried_at: new Date(0).toISOString(), sent_at: null, sent_text: null }).eq("singleton", true);
});

afterAll(() => {
  marketplaceTransport.request = real;
  for (const k of ["CI", "ZIFFR_DEMO_ONLY", "ZIFFR_MARKETPLACE", "ZIFFR_MARKETPLACE_URL"]) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
  forgetStoredSettings();
});

describe("the daily message", () => {
  it("holds the Installation ID and the version and nothing else", async () => {
    expect(await sendInstallationMessage()).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("https://market.example.com/v1/installations");
    expect(sent[0].bare).toBe(true);
    expect(Object.keys(JSON.parse(sent[0].body!)).sort()).toEqual(["installation", "ziffr"]);
  });

  it("goes once a day, also when two runs meet", async () => {
    const both = await Promise.all([sendInstallationMessage(), sendInstallationMessage()]);
    expect(both.filter(Boolean)).toHaveLength(1);
    expect(await sendInstallationMessage(new Date(Date.now() + 60 * 60 * 1000))).toBe(false);
    expect(await sendInstallationMessage(new Date(Date.now() + 24 * 60 * 60 * 1000))).toBe(true);
    expect(sent).toHaveLength(2);
  });

  it("waits for the next day after a failure", async () => {
    status = 500;
    expect(await sendInstallationMessage()).toBe(false);
    status = 200;
    expect(await sendInstallationMessage()).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it("sends nothing while off, from a demo, or before the set-up step is finished", async () => {
    process.env.ZIFFR_MARKETPLACE = "off";
    expect(await sendInstallationMessage()).toBe(false);
    process.env.ZIFFR_MARKETPLACE = "on";
    process.env.ZIFFR_DEMO_ONLY = "1";
    expect(await sendInstallationMessage()).toBe(false);
    delete process.env.ZIFFR_DEMO_ONLY;
    await db().from("marketplace_connection").update({ setup_finished_at: null }).eq("singleton", true);
    expect(await sendInstallationMessage()).toBe(false);
    expect(sent).toHaveLength(0);
  });
});
