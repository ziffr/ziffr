import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";
import { verifyTurnstile } from "../src/turnstile.ts";
import { loadDigestConfig } from "../src/lead-digest.ts";

const cfg = { turnstileSecret: "s", turnstileVerifyUrl: "http://x/", turnstileHostnames: ["ziffr.net", "www.ziffr.net"] };
const answer = (o: unknown) => (async () => ({ ok: true, json: async () => o })) as unknown as typeof fetch;
const check = (o: unknown, c = cfg) => verifyTurnstile("tok", null, c, answer(o));

describe("turnstile answer checks", () => {
  it("accepts the right site and action", async () => {
    expect(await check({ success: true, hostname: "ziffr.net", action: "agent-chat" })).toBe(true);
    expect(await check({ success: true, hostname: "WWW.ziffr.net", action: "agent-chat" })).toBe(true);
  });
  it("refuses a wrong hostname, a wrong or missing action, and a failed check", async () => {
    expect(await check({ success: true, hostname: "evil.example", action: "agent-chat" })).toBe(false);
    expect(await check({ success: true, hostname: "ziffr.net.evil.example", action: "agent-chat" })).toBe(false);
    expect(await check({ success: true, hostname: "ziffr.net", action: "login" })).toBe(false);
    expect(await check({ success: true, hostname: "ziffr.net" })).toBe(false);
    expect(await check({ success: true, action: "agent-chat" })).toBe(false);
    expect(await check({ success: false, hostname: "ziffr.net", action: "agent-chat" })).toBe(false);
  });
  it("Cloudflare's always-pass test secret answers example.com: refused unless that host is allowed", async () => {
    const test = { success: true, hostname: "example.com", action: "agent-chat" };
    expect(await check(test)).toBe(false);
    expect(await check(test, { ...cfg, turnstileHostnames: ["example.com"] })).toBe(true);
  });
  it("hostnames: default list, TURNSTILE_HOSTNAMES, localhost only with DEV_TURNSTILE_HOSTNAMES=1", () => {
    const base = { SESSION_SECRET: "s", IP_SALT: "i", ZIFFR_TURNSTILE_SECRET: "t" };
    expect(loadConfig(base).turnstileHostnames).toEqual(["ziffr.net", "www.ziffr.net"]);
    expect(loadConfig({ ...base, TURNSTILE_HOSTNAMES: "a.example" }).turnstileHostnames).toEqual(["a.example"]);
    expect(loadConfig({ ...base, DEV_TURNSTILE_HOSTNAMES: "1" }).turnstileHostnames).toContain("localhost");
  });
});

describe("the two configs are separate", () => {
  it("the chat service loads without any mail setting", () => {
    expect(() => loadConfig({ SESSION_SECRET: "s", IP_SALT: "i", ZIFFR_TURNSTILE_SECRET: "t" })).not.toThrow();
  });
  it("the digest loads without the Turnstile or session secret", () => {
    expect(loadDigestConfig({ ZIFFR_SMTP_URL: "smtps://u:p@h", AGENT_DIGEST_TO: "a@b.example" }).from).toBe("hello@ziffr.net");
  });
});
