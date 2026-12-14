import { describe, expect, it } from "vitest";
import { filterMessage, normalise, originAllowed, parseConversation, MAX_MESSAGE_CHARS } from "../src/guard.ts";
import { ipGroup, ipHash } from "../src/ip.ts";
import { issueToken, verifyToken, SESSION_TTL_S } from "../src/session.ts";
import { verifyTurnstile } from "../src/turnstile.ts";
import { cappedTokens, costUsd } from "../src/pricing.ts";

describe("origin", () => {
  it("allows only listed origins", () => {
    expect(originAllowed("https://ziffr.net", ["https://ziffr.net"])).toBe(true);
    expect(originAllowed("https://evil.example", ["https://ziffr.net"])).toBe(false);
    expect(originAllowed(undefined, ["https://ziffr.net"])).toBe(false);
    expect(originAllowed("https://ziffr.net.evil.example", ["https://ziffr.net"])).toBe(false);
  });
});

describe("input caps and filter", () => {
  it("filters empty, long, gibberish, repeated and control input", () => {
    expect(filterMessage("   ")).toBe("empty");
    expect(filterMessage("a".repeat(MAX_MESSAGE_CHARS + 1))).toBe("too_long");
    expect(filterMessage("!!!!!!!!!!!!!!!!!!")).toBe("gibberish");
    expect(filterMessage("12345 67890 12345")).toBe("gibberish");
    expect(filterMessage("hello hello hello hello hello hello hello")).toBe("gibberish");
    expect(filterMessage("bad\u0000byte question")).toBe("gibberish");
    expect(filterMessage("x".repeat(80))).toBe("gibberish");
    expect(filterMessage("What does Ziffr cost?")).toBeNull();
    // Combining marks and C1 controls are refused; an accent in one piece is fine; invisible format characters are not a reason to refuse.
    for (const bad of ["What does Zif\u0338fr cost?", "What\u0085 does Ziffr cost?"]) expect(filterMessage(bad), bad).toBe("gibberish");
    for (const ok of ["What\u200B does Ziffr cost?", "What does Ziffr cost?\u202E", "What does Ziffr cost?\u{E0041}"]) expect(filterMessage(ok), ok).toBeNull();
    expect(filterMessage("\u200B\u200D")).toBe("empty");
    expect(filterMessage("Was kostet Ziffr für ein Café?")).toBeNull();
  });
  it("strips invisible characters from user turns, so the model and the cache key see the same text", () => {
    const r = parseConversation({ messages: [{ role: "user", content: "What\u200B is\u202E Ziffr?" }] });
    expect(r.ok && r.turns[0].content).toBe("What is Ziffr?");
  });
  it("accepts a conversation within the caps and refuses the rest", () => {
    expect(parseConversation({ messages: [{ role: "user", content: "hi there" }] }).ok).toBe(true);
    expect(parseConversation({ messages: [] }).ok).toBe(false);
    expect(parseConversation({ messages: [{ role: "assistant", content: "x" }] }).ok).toBe(false);
    expect(parseConversation({ messages: [{ role: "user", content: { type: "image" } }] }).ok).toBe(false);
    expect(parseConversation({ messages: [{ role: "system", content: "x" }] }).ok).toBe(false);
    expect(parseConversation({ messages: [{ role: "user", content: "a".repeat(501) }] })).toEqual({ ok: false, reason: "too_long" });
    const seven = Array.from({ length: 13 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "q" }));
    expect(parseConversation({ messages: seven })).toEqual({ ok: false, reason: "too_many_turns" });
    expect(parseConversation({ messages: Array.from({ length: 14 }, () => ({ role: "user", content: "q" })) }).ok).toBe(false);
    expect(parseConversation(null).ok).toBe(false);
  });
  it("normalises questions for the cache", () => {
    expect(normalise("  What IS Ziffr?? ")).toBe("what is ziffr");
  });
});

describe("addresses", () => {
  it("groups IPv6 by /64 and leaves IPv4 alone", () => {
    expect(ipGroup("203.0.113.9")).toBe("203.0.113.9");
    expect(ipGroup("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe(ipGroup("2001:db8:1:2::1"));
    expect(ipGroup("2001:db8:1:2::1")).not.toBe(ipGroup("2001:db8:1:3::1"));
    expect(ipGroup("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(ipGroup("not an ip")).toBe("invalid");
  });
  it("hashes with a salt and never returns the address", () => {
    const h = ipHash("203.0.113.9", "salt-a");
    expect(h).not.toContain("203");
    expect(h).toBe(ipHash("203.0.113.9", "salt-a"));
    expect(h).not.toBe(ipHash("203.0.113.9", "salt-b"));
  });
});

describe("session token", () => {
  it("verifies, expires and rejects tampering", () => {
    const now = 1_800_000_000_000;
    const t = issueToken("secret", now);
    expect(verifyToken(t.token, "secret", now + 1000)).toBe(t.sessionId);
    expect(verifyToken(t.token, "secret", now + (SESSION_TTL_S + 1) * 1000)).toBeNull();
    expect(verifyToken(t.token, "other", now)).toBeNull();
    const [id, exp, mac] = t.token.split(".");
    expect(verifyToken(`${id}.${Number(exp) + 999}.${mac}`, "secret", now)).toBeNull();
    expect(verifyToken("junk", "secret", now)).toBeNull();
    expect(verifyToken(undefined, "secret", now)).toBeNull();
  });
});

describe("Turnstile", () => {
  // Cloudflare's documented test secrets: 1x...AA always passes, 2x...AA always fails. Stubbed here; the live call is checked by hand.
  const PASS = "1x0000000000000000000000000000000AA";
  const FAIL = "2x0000000000000000000000000000000AA";
  const stub: typeof fetch = async (_u, init) => {
    const secret = (init?.body as URLSearchParams).get("secret");
    return new Response(JSON.stringify({ success: secret === PASS, hostname: "ziffr.net", action: "agent-chat" }), { status: 200 });
  };
  const cfg = (s: string) => ({ turnstileSecret: s, turnstileVerifyUrl: "https://example.invalid/siteverify", turnstileHostnames: ["ziffr.net"] });
  it("passes and fails by the secret, and fails closed on errors", async () => {
    expect(await verifyTurnstile("tok", null, cfg(PASS), stub)).toBe(true);
    expect(await verifyTurnstile("tok", null, cfg(FAIL), stub)).toBe(false);
    expect(await verifyTurnstile("", null, cfg(PASS), stub)).toBe(false);
    expect(await verifyTurnstile({}, null, cfg(PASS), stub)).toBe(false);
    expect(await verifyTurnstile("tok", null, cfg("x"), async () => { throw new Error("down"); })).toBe(false);
    expect(await verifyTurnstile("tok", null, cfg("x"), async () => new Response("nope", { status: 500 }))).toBe(false);
  });
});

describe("cost", () => {
  it("prices a call from usage, with the long-prompt rate above 100k", () => {
    expect(costUsd({ input_tokens: 100_000, output_tokens: 0 })).toBeCloseTo(0.01);
    expect(costUsd({ input_tokens: 1_000_000, output_tokens: 0 })).toBeCloseTo(0.5);
    expect(costUsd({ input_tokens: 0, output_tokens: 90_000 })).toBeCloseTo(0.045);
    expect(costUsd({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 60_000, cache_creation_input_tokens: 0 })).toBeCloseTo(0.0006);
    expect(costUsd({ input_tokens: 10, output_tokens: 0, cache_creation_input_tokens: 100_000 })).toBeCloseTo((10 * 0.5 + 100_000 * 0.5 * 1.25) / 1e6);
  });
});

describe("per-chat token cap", () => {
  it("does not charge a visitor for a cold cache: writing the shared 69k digest counts a tenth, like reading it", () => {
    const cold = { input_tokens: 200, output_tokens: 300, cache_creation_input_tokens: 69_000, cache_read_input_tokens: 0 };
    const warm = { input_tokens: 200, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 69_000 };
    expect(cappedTokens(cold)).toBe(cappedTokens(warm));
    // Two tool rounds on a cold cache stay far below the default cap of 60,000.
    expect(cappedTokens(cold) + cappedTokens(warm)).toBeLessThan(20_000);
  });
});
