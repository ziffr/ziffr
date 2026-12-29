// Without an Admin Address the Installation pages (GLOSSARY: Installation Admin) ask an old session to sign in again.
import { afterEach, describe, expect, it, vi } from "vitest";
import { needsSignInAgain } from "./installation";

vi.mock("server-only", () => ({}));
// The module also reads the session; nothing here does.
vi.mock("./db", () => ({ db: {} }));

const at = (hoursAgo: number) => ({ personId: "p", signedInAt: new Date(Date.now() - hoursAgo * 3_600_000).toISOString() });
afterEach(() => vi.unstubAllEnvs());

describe("needsSignInAgain", () => {
  it("asks an old or unreadable sign-in where there is no Admin Address", () => {
    vi.stubEnv("ZIFFR_ADMIN_URL", "");
    expect(needsSignInAgain(at(1))).toBe(false);
    expect(needsSignInAgain(at(9))).toBe(true);
    expect(needsSignInAgain({ personId: "p" })).toBe(true);
  });
  it("leaves it to the Admin Address's own session limits where there is one", () => {
    vi.stubEnv("ZIFFR_ADMIN_URL", "https://admin.example.com");
    vi.stubEnv("ZIFFR_SITE_URL", "https://app.example.com");
    expect(needsSignInAgain(at(24 * 30))).toBe(false);
  });
});
