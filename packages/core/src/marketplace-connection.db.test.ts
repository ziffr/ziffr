// The Marketplace connection against the database (spec 0070): the daily message goes only while the connection is on
// and the Installation in use, holds two fields, once a day, and never fails the job.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { checkMarketplaceVersions, marketplaceHandOverAddress, marketplaceOn, marketplaceTransport } from "./marketplace";
import { installationId } from "./license";
import { countNumber, finishMarketplaceSetup, marketplaceConnectionView, noteMarketplaceNotice, sendInstallationMessage } from "./marketplace-connection";
import { forgetStoredSettings } from "./settings-in-effect";

const broken = vi.hoisted(() => ({ read: false }));
vi.mock("./settings-in-effect", async (original) => {
  const real = await original<typeof import("./settings-in-effect")>();
  return { ...real, settingsInEffectStrict: () => (broken.read ? Promise.reject(new Error("database down")) : real.settingsInEffectStrict()) };
});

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
  await db().from("installation_settings").delete().eq("name", "ZIFFR_MARKETPLACE");
  forgetStoredSettings();
});

afterAll(() => {
  marketplaceTransport.request = real;
  for (const k of ["CI", "ZIFFR_DEMO_ONLY", "ZIFFR_MARKETPLACE", "ZIFFR_MARKETPLACE_URL"]) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
  forgetStoredSettings();
});

describe("the daily message", () => {
  it("holds the Count Number and the version and nothing else", async () => {
    expect(await sendInstallationMessage()).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("https://market.example.com/v1/installations");
    expect(sent[0].bare).toBe(true);
    expect(Object.keys(JSON.parse(sent[0].body!)).sort()).toEqual(["installation", "ziffr"]);
    const id = await installationId();
    const { data } = await db().from("marketplace_connection").select("count_key").single();
    expect(JSON.parse(sent[0].body!).installation).toBe(countNumber(id, data!.count_key));
    expect(sent[0].body).not.toContain(id);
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
    expect(await marketplaceOn()).toBe(false);
    expect(await marketplaceHandOverAddress()).toBeNull();
    await checkMarketplaceVersions(true);
    expect(sent).toHaveLength(0);
  });
});

describe("when the stored settings cannot be read", () => {
  it("counts as off, so an owner's off holds", async () => {
    delete process.env.ZIFFR_MARKETPLACE;
    const before = process.env.ZIFFR_MARKETPLACE_DEFAULT;
    delete process.env.ZIFFR_MARKETPLACE_DEFAULT;
    broken.read = true;
    try {
      expect(await marketplaceOn()).toBe(false);
      expect(await marketplaceHandOverAddress()).toBeNull();
      await checkMarketplaceVersions(true);
      expect(await sendInstallationMessage()).toBe(false);
      expect(sent).toHaveLength(0);
    } finally {
      broken.read = false;
      process.env.ZIFFR_MARKETPLACE_DEFAULT = before;
    }
  });
});

describe("the answers of an Installation Admin", () => {
  const saved = async () => (await db().from("installation_settings").select("value").eq("name", "ZIFFR_MARKETPLACE").maybeSingle()).data?.value ?? null;
  const admin = { personId: `t-${randomUUID()}` };

  beforeAll(async () => {
    await db().from("profiles").insert({ id: admin.personId, name: "Marketplace Test", role: "", color: "#000", email: `${admin.personId}@example.test` }).throwOnError();
    await db().from("installation_admins").insert({ person_id: admin.personId }).throwOnError();
  });
  afterAll(async () => {
    await db().from("installation_admins").delete().eq("person_id", admin.personId);
    await db().from("profiles").delete().eq("id", admin.personId);
  });

  it("Keep it on records that the notice was seen and writes no setting", async () => {
    delete process.env.ZIFFR_MARKETPLACE;
    await db().from("marketplace_connection").update({ notice_seen_at: null, setup_finished_at: null }).eq("singleton", true);
    await noteMarketplaceNotice(admin);
    expect(await saved()).toBeNull();
    const { data } = await db().from("marketplace_connection").select("notice_seen_at, setup_finished_at").single();
    expect(data!.notice_seen_at).not.toBeNull();
    expect(data!.setup_finished_at).toBeNull();
  });

  it("sends nothing where the set-up step's choice was never saved, and shows the connection as off", async () => {
    delete process.env.ZIFFR_MARKETPLACE;
    await db().from("marketplace_connection").update({ setup_finished_at: null }).eq("singleton", true);
    expect((await marketplaceConnectionView(admin)).on).toBe(false);
    expect(await sendInstallationMessage()).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("says a choice was saved when only noting the finished step fails", async () => {
    delete process.env.ZIFFR_MARKETPLACE;
    await db().from("marketplace_connection").update({ setup_finished_at: null }).eq("singleton", true);
    const client = db();
    const from = client.from.bind(client);
    const spy = vi.spyOn(client, "from").mockImplementation(((table: string) => {
      const builder = from(table as never);
      if (table === "marketplace_connection") Object.assign(builder, { update: () => ({ eq: async () => ({ error: { message: "disk full" } }) }) });
      return builder;
    }) as never);
    try {
      await expect(finishMarketplaceSetup(admin, false)).rejects.toThrow(/choice is saved/);
    } finally {
      spy.mockRestore();
    }
    expect(await saved()).toBe("off");
    await db().from("installation_settings").delete().eq("name", "ZIFFR_MARKETPLACE").throwOnError();
    forgetStoredSettings();
  });

  it("keeps an off chosen at set-up when it cannot be saved: set-up stays unfinished and nothing is sent", async () => {
    delete process.env.ZIFFR_MARKETPLACE;
    await db().from("marketplace_connection").update({ setup_finished_at: null }).eq("singleton", true);
    const client = db();
    const from = client.from.bind(client);
    const spy = vi.spyOn(client, "from").mockImplementation(((table: string) => {
      const builder = from(table as never);
      if (table === "installation_settings") Object.assign(builder, { upsert: async () => ({ error: { message: "disk full" } }) });
      return builder;
    }) as never);
    try {
      await expect(finishMarketplaceSetup(admin, false)).rejects.toThrow(/stays off/);
    } finally {
      spy.mockRestore();
    }
    const { data } = await db().from("marketplace_connection").select("setup_finished_at").single();
    expect(data!.setup_finished_at).toBeNull();
    expect(await sendInstallationMessage()).toBe(false);
    expect(sent).toHaveLength(0);
  });
});
