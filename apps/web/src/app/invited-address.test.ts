// "Sign in as" on an Invitation (ticket #2938): the invited address reaches the sign-in form only from that action of
// someone signed in with another address. The link alone, on a plain visit, fills in nothing and looks nothing up.
import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const { invitationFor } = vi.hoisted(() => ({ invitationFor: vi.fn() }));
let viewer: { personId: string; verifiedEmail: string } | null = null;

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));
vi.mock("@/lib/auth", () => ({
  authClient: async () => ({ auth: { signOut: async () => ({}) } }),
  signedIn: async () => viewer,
  sessionUser: async () => null,
  currentSessionClaim: async () => null,
  demoOnly: () => false,
  personFor: async () => "",
  DEMO_COOKIE: "demo",
}));
vi.mock("@/lib/viewer", () => ({ currentActor: vi.fn(), WORKSPACE_COOKIE: "ws" }));
vi.mock("@/lib/installation", () => ({ atAdminAddress: async () => false }));
vi.mock("@ziffr/core/invitations", () => ({ invitationFor, acceptInvitation: vi.fn(), requestToJoin: vi.fn() }));

import { signInAsInvited, takeInvitedAddress } from "./auth-actions";

const TOKEN = "fakekey-invitation_0123456789";
const NEXT = `/invite/${TOKEN}`;
const BACK = `redirect:/login?next=${encodeURIComponent(NEXT)}`;

beforeEach(() => {
  jar.clear();
  invitationFor.mockReset().mockResolvedValue({ usable: true, forEmail: "a@example.test" });
  viewer = { personId: "t-b", verifiedEmail: "b@example.test" };
});

describe("the invited address on the sign-in page", () => {
  it("fills in nothing on a plain visit, and asks nothing about the Invitation", async () => {
    expect(await takeInvitedAddress(NEXT)).toBe("");
    expect(invitationFor).not.toHaveBeenCalled();
  });

  it("is carried over by Sign in as, and read once", async () => {
    await expect(signInAsInvited(TOKEN)).rejects.toThrow(BACK);
    expect(await takeInvitedAddress(NEXT)).toBe("a@example.test");
    expect(await takeInvitedAddress(NEXT)).toBe("");
  });

  it("is carried over for that Invitation only", async () => {
    await expect(signInAsInvited(TOKEN)).rejects.toThrow(BACK);
    expect(await takeInvitedAddress("/invite/another-token-0123456789")).toBe("");
  });

  it("is not set for someone signed out, or signed in with the invited address", async () => {
    viewer = null;
    await expect(signInAsInvited(TOKEN)).rejects.toThrow(BACK);
    viewer = { personId: "t-a", verifiedEmail: "a@example.test" };
    await expect(signInAsInvited(TOKEN)).rejects.toThrow(BACK);
    expect(jar.size).toBe(0);
  });

  it("never leads anywhere but the sign-in page", async () => {
    for (const token of ["//evil.example", "../../x", "a".repeat(80), ""]) {
      await expect(signInAsInvited(token)).rejects.toThrow(/^redirect:\/login$/);
    }
    expect(invitationFor).not.toHaveBeenCalled();
  });
});
