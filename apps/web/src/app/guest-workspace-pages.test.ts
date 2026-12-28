// A Guest sees only what is shared with them (GLOSSARY: Workspace Role): the Workspace pages that the menus do not offer
// a Guest send them away before loading anything. Owners, Admins and Members are not tested here: nothing changed for them.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { workspaceLinks } from "@/lib/settings-links";

// The pages import the database client at load; a made-up address is enough, as no page gets as far as a query.
const actor = vi.hoisted(() => {
  process.env.SUPABASE_URL = "http://127.0.0.1:1";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "not-a-key";
  return { role: "guest" };
});
vi.mock("@/lib/viewer", () => ({ currentActor: async () => ({ role: actor.role, personId: "p", workspaceId: "w" }), viewerId: async () => "p" }));
vi.mock("server-only", () => ({}));
// Whether the person holds Access Keys: a Guest with keys may still open /settings/keys.
const keys = vi.hoisted(() => ({ list: [] as { id: string }[] }));
vi.mock("@ziffr/core/access-keys", () => ({ listAccessKeys: async () => keys.list }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const PAGES: [string, () => Promise<{ default: (props: never) => Promise<unknown> }>, string][] = [
  ["/settings/workspace", () => import("./settings/workspace/page"), "/metrics"],
  ["/settings/plan", () => import("./settings/plan/page"), "/metrics"],
  ["/settings/keys", () => import("./settings/keys/page"), "/metrics"],
  ["/settings/starter-kits", () => import("./settings/starter-kits/page"), "/metrics"],
  ["/settings/library", () => import("./settings/library/page"), "/metrics"],
  ["/developer-tools", () => import("./developer-tools/page"), "/metrics"],
  ["/developer-tools/design", () => import("./developer-tools/design/page"), "/metrics"],
];

describe("Workspace pages for a Guest", () => {
  beforeEach(() => { actor.role = "guest"; keys.list = []; });
  for (const [path, load, to] of PAGES) {
    it(`${path} sends a Guest to ${to}`, async () => {
      const page = (await load()).default;
      await expect(page({ searchParams: Promise.resolve({}) } as never)).rejects.toThrow(`REDIRECT ${to}`);
    });
  }
});

describe("Access Keys of a Guest", () => {
  it("/settings/keys lets a Guest who holds keys in, to read and revoke them", async () => {
    actor.role = "guest";
    keys.list = [{ id: "k" }];
    const page = (await import("./settings/keys/page")).default;
    await expect(page()).rejects.not.toThrow(/^REDIRECT/);
  });
});

// A wrong guard must not lock everyone out: no role but a Guest is sent away. The page may fail later for want of a
// database; it must not be a redirect.
describe("Workspace pages for people who may open them", () => {
  for (const role of ["owner", "admin", "member"]) {
    for (const [path, load] of PAGES) {
      it(`${path} does not send a ${role} away`, async () => {
        actor.role = role;
        const page = (await load()).default;
        await expect(page({ searchParams: Promise.resolve({}) } as never)).rejects.not.toThrow(/^REDIRECT/);
      });
    }
  }
});

describe("the Workspace links of a Guest", () => {
  it("omit General and keep Connections, where they link their own Slack, Telegram or Teams account", () => {
    const hrefs = workspaceLinks("guest").map((l) => l.href);
    expect(hrefs).not.toContain("/settings/workspace");
    expect(hrefs).toContain("/connectors");
  });
});

// /themes only moved: everyone, a Guest too, lands on the Appearance page, which shows a Guest no App Content.
describe("/themes", () => {
  it("sends everyone to the App Content section of Appearance, keeping a chosen look", async () => {
    const page = (await import("./themes/page")).default;
    await expect(page({ searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT /settings/appearance#app-content");
    await expect(page({ searchParams: Promise.resolve({ id: "7" }) })).rejects.toThrow("REDIRECT /settings/appearance?id=7#app-content");
    await expect(page({ searchParams: Promise.resolve({ standard: "oslo" }) })).rejects.toThrow("REDIRECT /settings/appearance?standard=oslo#app-content");
    await expect(page({ searchParams: Promise.resolve({ id: "x/../" }) })).rejects.toThrow("REDIRECT /settings/appearance#app-content");
    await expect(page({ searchParams: Promise.resolve({ flavour: "app-look" }) })).rejects.toThrow("REDIRECT /settings/appearance#app-look");
  });
});
