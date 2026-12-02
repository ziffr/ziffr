import { describe, expect, it, vi } from "vitest";
import { allowedProps, captureBody, distinctId, onceId, track } from "./analytics";

const who = { personId: "11111111-2222-4333-8444-555555555555", workspaceId: "aaaaaaaa-2222-4333-8444-555555555555" };
const env = { ZIFFR_POSTHOG_KEY: "phc_x", ZIFFR_ANALYTICS_SALT: "salt" };

describe("allowlist", () => {
  it("drops unlisted events, keys and values", () => {
    expect(allowedProps("secret_event", {})).toBeNull();
    expect(allowedProps("invitation_sent", { role: "member", by: "email", email: "a@b.c" })).toEqual({ role: "member", by: "email" });
    expect(allowedProps("invitation_sent", { role: "someone@example.com" })).toEqual({});
    expect(allowedProps("access_key_created", { scopes: Number.NaN })).toEqual({});
    expect(allowedProps("access_key_created", { scopes: 3 })).toEqual({ scopes: 3 });
    expect(allowedProps("toString", {})).toBeNull();
  });
});

describe("identity", () => {
  it("is stable and does not hold the raw id", () => {
    const a = distinctId("salt", who);
    expect(a).toBe(distinctId("salt", who));
    expect(a).not.toContain(who.personId);
    expect(a).not.toBe(distinctId("other", who));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
  it("sends no profile, no address and the Workspace as a group", () => {
    const body = captureBody("k", "salt", who, "dashboard_created") as { properties: Record<string, unknown> };
    expect(body.properties).toMatchObject({ $process_person_profile: false, $ip: null, $groups: { workspace: who.workspaceId } });
    expect(JSON.stringify(body)).not.toContain(who.personId);
  });
  it("makes the same once-id for the same parts", () => {
    expect(onceId("a", "b")).toBe(onceId("a", "b"));
    expect(onceId("a", "b")).toMatch(/^[0-9a-f-]{36}$/);
  });
});

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("track", () => {
  it("does nothing without the key or the salt", () => {
    const send = vi.fn();
    track(who, "dashboard_created", {}, { env: { ZIFFR_POSTHOG_KEY: "k" }, send: send as never });
    track(who, "dashboard_created", {}, { env: { ZIFFR_ANALYTICS_SALT: "s" }, send: send as never });
    track(who, "dashboard_created", {}, { env: {}, send: send as never });
    expect(send).not.toHaveBeenCalled();
  });
  it("sends an allowed event and never throws", async () => {
    const send = vi.fn().mockRejectedValue(new Error("down"));
    track(who, "dashboard_created", {}, { env, send: send as never, on: async () => true });
    await flush();
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0]).toBe("https://eu.i.posthog.com/capture/");
    expect(() => track(who, "dashboard_created", {}, { env, send: (() => { throw new Error("x"); }) as never, on: async () => true })).not.toThrow();
  });
  it("sends nothing when Product analytics is off or cannot be read", async () => {
    const send = vi.fn();
    track(who, "dashboard_created", {}, { env, send: send as never, on: async () => false });
    track(who, "dashboard_created", {}, { env, send: send as never, on: async () => { throw new Error("db"); } });
    await flush();
    expect(send).not.toHaveBeenCalled();
  });
  it("does not send an unlisted event or to a plain http host", () => {
    const send = vi.fn();
    track(who, "nope" as never, {}, { env, send: send as never });
    track(who, "dashboard_created", {}, { env: { ...env, ZIFFR_POSTHOG_HOST: "http://x.test" }, send: send as never });
    expect(send).not.toHaveBeenCalled();
  });
});

describe("productAnalyticsOn", () => {
  it("is on unless the setting says false, and off when the read fails", async () => {
    vi.resetModules();
    const read = vi.fn();
    vi.doMock("./settings-in-effect", () => ({ settingsInEffectStrict: read }));
    const mod = await import("./analytics");
    read.mockResolvedValueOnce({});
    expect(await mod.productAnalyticsOn()).toBe(true);
    mod.forgetProductAnalyticsGate();
    read.mockResolvedValueOnce({ ZIFFR_USAGE_STATISTICS: "false" });
    expect(await mod.productAnalyticsOn()).toBe(false);
    mod.forgetProductAnalyticsGate();
    read.mockRejectedValueOnce(new Error("db"));
    expect(await mod.productAnalyticsOn()).toBe(false);
    expect(await mod.productAnalyticsOn()).toBe(false); // cached: no second read
    expect(read).toHaveBeenCalledTimes(3);
    vi.doUnmock("./settings-in-effect");
  });
});
