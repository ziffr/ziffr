// The Send Email Hook's signature check (spec 0025, #198): Standard Webhooks, with the secret Docker makes. A forged
// call would make Ziffr send sign-in emails to anyone, so this check is the whole defence.
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { authMail, authHookSecrets, authHookSigned, firstHookCall, sendAuthEmail } from "./auth-email";

const sent = vi.hoisted(() => [] as string[]);
vi.mock("./sign-in-codes", () => ({ issueSignInCode: async () => "482913" }));
vi.mock("./settings-in-effect", () => ({ settingsInEffect: async () => ({ ZIFFR_SITE_URL: "https://app.example.com" }) }));
vi.mock("./mail", async (original) => ({ ...(await original<typeof import("./mail")>()), mailEnabled: () => true, sendMail: async (m: { text: string }) => { sent.push(m.text); } }));

const KEY = Buffer.alloc(32, 9);
const SECRET = `v1,whsec_${KEY.toString("base64")}`;
const sign = (id: string, ts: string, body: string, key = KEY) => `v1,${createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64")}`;
const now = 1_790_000_000_000;
const ts = String(now / 1000);

describe("the Send Email Hook's secret", () => {
  it("is read as Auth takes it, and not at all when malformed", () => {
    expect(authHookSecrets({ ZIFFR_AUTH_HOOK_SECRET: SECRET })).toEqual([KEY]);
    expect(authHookSecrets({ ZIFFR_AUTH_HOOK_SECRET: `whsec_${KEY.toString("base64")}` })).toEqual([KEY]);
    // While one replaces another, Auth takes several separated by |.
    const other = Buffer.alloc(32, 3);
    expect(authHookSecrets({ ZIFFR_AUTH_HOOK_SECRET: `${SECRET}|v1,whsec_${other.toString("base64")}` })).toEqual([KEY, other]);
    for (const bad of [undefined, "", "secret", "v1,whsec_", `v1,whsec_${Buffer.alloc(8).toString("base64")}`, "v1,whsec_not base64!", `${SECRET}|nonsense`]) {
      expect(authHookSecrets({ ZIFFR_AUTH_HOOK_SECRET: bad })).toEqual([]);
    }
  });
});

describe("a hook call's signature", () => {
  const body = JSON.stringify({ user: { email: "a@example.test" } });
  it("passes when signed with the secret a moment ago, also among several signatures", () => {
    expect(authHookSigned([KEY], { id: "msg_1", timestamp: ts, signature: sign("msg_1", ts, body) }, body, now)).toBe(true);
    expect(authHookSigned([KEY], { id: "msg_1", timestamp: ts, signature: `v1,AAAA ${sign("msg_1", ts, body)}` }, body, now)).toBe(true);
  });
  it("fails for another secret, another body, id or time, a stale or future call, and anything missing", () => {
    const good = { id: "msg_1", timestamp: ts, signature: sign("msg_1", ts, body) };
    expect(authHookSigned([KEY], { ...good, signature: sign("msg_1", ts, body, Buffer.alloc(32, 1)) }, body, now)).toBe(false);
    expect(authHookSigned([KEY], good, `${body} `, now)).toBe(false);
    expect(authHookSigned([KEY], { ...good, id: "msg_2" }, body, now)).toBe(false);
    expect(authHookSigned([KEY], good, body, now + 301_000)).toBe(false);
    expect(authHookSigned([KEY], good, body, now - 301_000)).toBe(false);
    const old = String(now / 1000 - 400);
    expect(authHookSigned([KEY], { id: "msg_1", timestamp: old, signature: sign("msg_1", old, body) }, body, now)).toBe(false);
    expect(authHookSigned([KEY], { ...good, signature: null }, body, now)).toBe(false);
    expect(authHookSigned([KEY], { ...good, id: null }, body, now)).toBe(false);
    expect(authHookSigned([KEY], { ...good, timestamp: "soon" }, body, now)).toBe(false);
    expect(authHookSigned([KEY], { ...good, signature: good.signature.replace("v1,", "v2,") }, body, now)).toBe(false);
  });
});

describe("a hook call sent again", () => {
  it("is taken once within its window, and again once the window has passed", () => {
    expect(firstHookCall("msg_replayed", now)).toBe(true);
    expect(firstHookCall("msg_replayed", now + 1000)).toBe(false);
    expect(firstHookCall("msg_other", now + 1000)).toBe(true);
    expect(firstHookCall("msg_replayed", now + 11 * 60_000)).toBe(true);
  });
});

describe("where a sign-in link may lead back to", () => {
  afterEach(() => { delete process.env.ZIFFR_ADMIN_URL; delete process.env.SUPABASE_PUBLIC_URL; sent.length = 0; });
  const email = (redirect_to: string) => sendAuthEmail({ user: { email: "ann@example.com" }, email_data: { email_action_type: "magiclink", token_hash: "a".repeat(32), redirect_to } });

  it("is this Ziffr's address, and the Admin Address only where one is set (spec 0066)", async () => {
    process.env.SUPABASE_PUBLIC_URL = "https://app.example.com";
    await email("https://app.example.com/auth/callback");
    await expect(email("https://admin.example.com/auth/callback")).rejects.toThrow("redirect_outside");
    process.env.ZIFFR_ADMIN_URL = "https://admin.example.com";
    await email("https://admin.example.com/auth/callback");
    expect(sent).toHaveLength(2);
    expect(sent[1]).toContain(encodeURIComponent("https://admin.example.com/auth/callback"));
    for (const other of ["https://admin.example.com.evil.test/auth/callback", "https://evil.test/auth/callback"]) await expect(email(other)).rejects.toThrow("redirect_outside");
  });
});

describe("the Sign-in Code in the email", () => {
  afterEach(() => { delete process.env.SUPABASE_PUBLIC_URL; sent.length = 0; });
  const send = async (kind: string) => {
    process.env.SUPABASE_PUBLIC_URL = "https://app.example.com";
    await sendAuthEmail({ user: { email: "ann@example.com" }, email_data: { email_action_type: kind, token: "7305128846", token_hash: "a".repeat(32) } });
    return sent.at(-1)!;
  };

  it("is Ziffr's own, next to the link where the sign-in screen asks for one", async () => {
    for (const kind of ["magiclink", "signup", "recovery"]) {
      const text = await send(kind);
      expect(text).toContain("/auth/v1/verify?token=");
      expect(text).toMatch(/^482913$/m);
      // A preview or lock screen shows the first lines: safety words, never the code.
      expect(text.startsWith("The link and the code work once")).toBe(true);
      expect(text.slice(0, 200)).not.toContain("482913");
      // The code comes first, then the link.
      expect(text.indexOf("482913")).toBeLessThan(text.indexOf("Or open this link:"));
      expect(text.indexOf("Or open this link:")).toBeLessThan(text.indexOf("/auth/v1/verify?token="));
      expect(text).not.toContain("7305128846");
    }
    expect(await send("invite")).not.toContain("482913");
  });
});

describe("a sign-in email with a code", () => {
  it("draws the code large above the button, and leaves a mail without a code as it was", () => {
    const { html } = authMail("a@example.org", "s", "Lead:", "Sign in", "https://ziffr.example/x", "482913");
    expect(html).toContain('letter-spacing:6px;">482913</p>');
    expect(html.indexOf("482913</p>")).toBeLessThan(html.indexOf('class="btn"'));
    expect(authMail("a@example.org", "s", "Lead:", "Sign in", "https://ziffr.example/x").text).toMatch(/^Lead:\n\n</);
  });
});
