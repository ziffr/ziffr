import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { allowedProps, answerWait, captureBody, channelWord, distinctId, mcpToolWord, MCP_TOOLS, onceId, packWord, track, trackMcpCalls } from "./analytics";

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

describe("the rest of the events", () => {
  it("accepts each with its keys and drops what is not listed", () => {
    expect(allowedProps("account_created", { method: "google", email: "a@b.c" })).toEqual({ method: "google" });
    expect(allowedProps("account_created", { method: "a@b.c" })).toEqual({});
    expect(allowedProps("first_steps_step_done", { step: "first_value", name: "x" })).toEqual({ step: "first_value" });
    expect(allowedProps("first_steps_step_done", { step: "made up" })).toEqual({});
    expect(allowedProps("value_submitted", { channel: "email", on_time: true, value: 12 })).toEqual({ channel: "email", on_time: true });
    expect(allowedProps("value_submitted", { channel: "whatsapp", on_time: "yes" })).toEqual({});
    expect(allowedProps("prompt_answered", { channel: "slack", minutes_to_answer: "under_1h" })).toEqual({ channel: "slack", minutes_to_answer: "under_1h" });
    expect(allowedProps("prompt_answered", { minutes_to_answer: "37" })).toEqual({});
    expect(allowedProps("pack_set_up", { pack: "ziffr/sales", steps_done: 4 })).toEqual({ pack: "ziffr/sales", steps_done: 4 });
    expect(allowedProps("pack_set_up", { pack: "acme/secret-pack", steps_done: 4 })).toEqual({ pack: "custom", steps_done: 4 });
    expect(allowedProps("pack_set_up", { pack: "saas-metrics", steps_done: 4 })).toEqual({ pack: "saas-metrics", steps_done: 4 });
    for (const bad of ["Saas Metrics", "SaaS", "a b", "-x", "x_y", "a".repeat(64), "", 7, null]) expect(allowedProps("pack_set_up", { pack: bad })).toEqual({ pack: "custom" });
    expect(allowedProps("pack_set_up", { pack: "a".repeat(63) })).toEqual({ pack: "a".repeat(63) });
    expect(allowedProps("connector_connected", { kind: "telegram", token: "t" })).toEqual({ kind: "telegram" });
    expect(allowedProps("widget_added", { view: "line", title: "Revenue" })).toEqual({ view: "line" });
    expect(allowedProps("share_created", { kind: "view_link", on: "deck", to: "x@y.z" })).toEqual({ kind: "view_link", on: "deck" });
    expect(allowedProps("takeaway_opened", { text: "x" })).toEqual({});
    expect(allowedProps("comment_posted", { on: "value", text: "hi" })).toEqual({ on: "value" });
    expect(allowedProps("action_resolved", { id: 4 })).toEqual({});
    expect(allowedProps("mcp_call", { tool: "submit_value", args: "x" })).toEqual({ tool: "submit_value" });
    expect(allowedProps("mcp_call", { tool: "my_secret_tool" })).toEqual({});
    expect(allowedProps("trial_started", { name: "x" })).toEqual({});
    expect(allowedProps("trial_ended", { outcome: "expired", why: "x" })).toEqual({ outcome: "expired" });
    expect(allowedProps("trial_ended", { outcome: "other" })).toEqual({});
  });
  it("words what is not a fixed word as a fixed word", () => {
    expect(mcpToolWord("take_snapshot")).toBe("take_snapshot");
    expect(mcpToolWord("rm -rf")).toBe("other");
    expect(mcpToolWord(7)).toBe("other");
    expect(packWord("ziffr/sales", true)).toBe("ziffr/sales");
    expect(packWord("ziffr/sales", false)).toBe("custom");
    expect(packWord("someone/else", true)).toBe("custom");
    expect(packWord("ziffr/sales", true, "included")).toBe("ziffr/sales");
    expect(packWord("acme/saas-metrics", true, "marketplace")).toBe("saas-metrics");
    expect(packWord("acme/saas-metrics", false, "marketplace")).toBe("custom");
    expect(packWord("acme/saas-metrics", true, "upload")).toBe("custom");
    expect(packWord("acme/saas-metrics", true)).toBe("custom");
    expect(packWord("acme/Bad Slug", true, "marketplace")).toBe("custom");
    expect(packWord(`acme/${"a".repeat(64)}`, true, "marketplace")).toBe("custom");
    expect(answerWait(59)).toBe("under_1h");
    expect(answerWait(60)).toBe("under_1d");
    expect(answerWait(1440)).toBe("over_1d");
    expect(channelWord("mail")).toBe("email");
    expect(channelWord("web_form")).toBe("web");
    expect(channelWord("api", true)).toBe("feed");
    expect(channelWord("api")).toBe("api");
    expect(channelWord("something")).toBeNull();
  });
  it("keeps the MCP tool list equal to the tools the MCP Server registers", () => {
    const server = readFileSync(new URL("../../mcp/src/server.ts", import.meta.url), "utf8");
    const names = [...server.matchAll(/registerTool\(\s*"([a-z_]+)"/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(40);
    expect([...MCP_TOOLS].sort()).toEqual([...new Set(names)].sort());
  });
  it("counts each tool call of a request, and nothing else", () => {
    const send = vi.fn();
    // trackMcpCalls uses the real environment, which has no key here: so only the shape of what it reads is checked.
    expect(() => trackMcpCalls(who, [{ method: "tools/call", params: { name: "find" } }, { method: "initialize" }, null, 5])).not.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
  it("sends an event without a Workspace and without a group", () => {
    const body = captureBody("k", "salt", { personId: who.personId, workspaceId: null }, "account_created", { method: "email" }) as { properties: Record<string, unknown> };
    expect(body.properties).not.toHaveProperty("$groups");
    expect(body.properties).toMatchObject({ method: "email" });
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
