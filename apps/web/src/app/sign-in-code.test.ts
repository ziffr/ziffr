// Signing in with the Sign-in Code (GLOSSARY): one answer for every miss, tries counted before the service hears a code.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifySignInCode } from "./auth-actions";

const claim = vi.fn();
const verifyOtp = vi.fn();
const signOut = vi.fn(async () => ({}));
const finish = vi.fn();
const take = vi.fn();
const jar = { delete: vi.fn() };
// The actions module reaches server-only modules this test has no need of.
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => jar }));
vi.mock("@ziffr/core/sign-in-limits", () => ({ claimSignInCodeTry: (...a: unknown[]) => claim(...a), claimSignInLink: vi.fn(), networkAddress: () => null }));
vi.mock("@ziffr/core/sign-in-codes", () => ({ takeSignInCode: (...a: unknown[]) => take(...a) }));
vi.mock("@/lib/auth", () => ({ authClient: async () => ({ auth: { verifyOtp, signOut } }), DEMO_COOKIE: "demo", demoOnly: () => false }));
vi.mock("@ziffr/core/showcase-switch", () => ({ showcaseOnly: () => false }));
vi.mock("@/lib/installation", () => ({ atAdminAddress: async () => false }));
vi.mock("@/lib/viewer", () => ({ currentActor: vi.fn(), WORKSPACE_COOKIE: "ws" }));
vi.mock("@/lib/auth-settings", () => ({ forBrowser: vi.fn() }));
vi.mock("@/lib/turnstile", () => ({ turnstilePassed: vi.fn() }));
vi.mock("@/lib/sign-in-base", () => ({ signInBase: vi.fn() }));
vi.mock("@/lib/finish-sign-in", () => ({ finishSignIn: (...a: unknown[]) => finish(...a) }));

const session = { data: { session: { access_token: "t" }, user: { id: "u" } }, error: null };

beforeEach(() => {
  vi.clearAllMocks();
  claim.mockResolvedValue(true);
  finish.mockResolvedValue(true);
  verifyOtp.mockResolvedValue(session);
  take.mockResolvedValue({ tokenHash: "hash-of-the-link", type: "magiclink" });
});

describe("the sign-in code", () => {
  it("signs in and leads only inside Ziffr", async () => {
    expect(await verifySignInCode(" Ann@Example.com ", "123 456", "/dashboards")).toEqual({ to: "/dashboards" });
    expect(take).toHaveBeenCalledWith("ann@example.com", "123456");
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "hash-of-the-link", type: "magiclink" });
    expect(await verifySignInCode("ann@example.com", "123456", "https://elsewhere.example")).toEqual({ to: "/" });
  });

  it("answers a wrong code, a used link and a malformed one alike, and asks the service only about a code it holds", async () => {
    take.mockResolvedValueOnce(null);
    const wrong = await verifySignInCode("ann@example.com", "000000");
    expect(verifyOtp).not.toHaveBeenCalled();
    verifyOtp.mockResolvedValue({ data: { session: null, user: null }, error: { status: 403 } });
    expect(await verifySignInCode("ann@example.com", "123456")).toEqual(wrong);
    take.mockClear();
    expect(await verifySignInCode("ann@example.com", "abc")).toEqual(wrong);
    expect(take).not.toHaveBeenCalled();
  });

  it("asks the service nothing past the limit", async () => {
    claim.mockResolvedValue(false);
    expect(await verifySignInCode("ann@example.com", "123456")).toHaveProperty("error");
    expect(take).not.toHaveBeenCalled();
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("ends the session when the person may not be let in", async () => {
    finish.mockResolvedValue(false);
    expect(await verifySignInCode("ann@example.com", "123456")).toHaveProperty("error");
    expect(signOut).toHaveBeenCalled();
  });
});
