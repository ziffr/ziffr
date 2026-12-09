import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";

const base = { SESSION_SECRET: "s", IP_SALT: "i", ZIFFR_TURNSTILE_SECRET: "t" };

describe("numeric settings", () => {
  it("uses the defaults when unset", () => {
    const c = loadConfig(base);
    expect([c.port, c.dailyCapUsd, c.sessionTokenCap]).toEqual([8787, 5, 60_000]);
  });
  it("accepts good values", () => {
    const c = loadConfig({ ...base, PORT: "9000", DAILY_CAP_USD: "2.5", SESSION_TOKEN_CAP: "1000" });
    expect([c.port, c.dailyCapUsd, c.sessionTokenCap]).toEqual([9000, 2.5, 1000]);
  });
  it.each(["5usd", "", "  ", "0", "-3", "Infinity", "NaN", "1e999"])("refuses DAILY_CAP_USD=%j", (v) => {
    expect(() => loadConfig({ ...base, DAILY_CAP_USD: v })).toThrow(/DAILY_CAP_USD/);
  });
  it.each(["5usd", "", "0", "-1", "Infinity", "1.5"])("refuses SESSION_TOKEN_CAP=%j", (v) => {
    expect(() => loadConfig({ ...base, SESSION_TOKEN_CAP: v })).toThrow(/SESSION_TOKEN_CAP/);
  });
  it.each(["80a", "", "0", "-1", "Infinity", "80.5"])("refuses PORT=%j", (v) => {
    expect(() => loadConfig({ ...base, PORT: v })).toThrow(/PORT/);
  });
});

describe("listening address and proxies", () => {
  it("allows loopback without a proxy", () => {
    expect(() => loadConfig(base)).not.toThrow();
    expect(() => loadConfig({ ...base, HOST: "127.0.0.1" })).not.toThrow();
  });
  it("refuses a non-loopback HOST without TRUSTED_PROXIES", () => {
    expect(() => loadConfig({ ...base, HOST: "0.0.0.0" })).toThrow(/TRUSTED_PROXIES/);
  });
  it("accepts it with a proxy, or when allowed on purpose", () => {
    expect(loadConfig({ ...base, HOST: "0.0.0.0", TRUSTED_PROXIES: "10.205.0.2" }).trustedProxies).toEqual(["10.205.0.2"]);
    expect(() => loadConfig({ ...base, HOST: "0.0.0.0", ALLOW_NO_TRUSTED_PROXY: "1" })).not.toThrow();
  });
});
