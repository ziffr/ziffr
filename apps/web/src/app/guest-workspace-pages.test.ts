// A Guest sees only what is shared with them (GLOSSARY: Workspace Role): the Workspace pages that the menus do not offer
// a Guest send them away before loading anything. Owners, Admins and Members are not tested here: nothing changed for them.
import { beforeEach, describe, expect, it, vi } from "vitest";

// The pages import the database client at load; a made-up address is enough, as no page gets as far as a query.
const actor = vi.hoisted(() => {
  process.env.SUPABASE_URL = "http://127.0.0.1:1";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "not-a-key";
  return { role: "guest" };
});
vi.mock("@/lib/viewer", () => ({ currentActor: async () => ({ role: actor.role, personId: "p", workspaceId: "w" }), viewerId: async () => "p" }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const PAGES: [string, () => Promise<{ default: (props: never) => Promise<unknown> }>, string][] = [
  ["/settings/workspace", () => import("./settings/workspace/page"), "/metrics"],
  ["/settings/keys", () => import("./settings/keys/page"), "/metrics"],
  ["/settings/packs", () => import("./settings/packs/page"), "/metrics"],
  ["/settings/library", () => import("./settings/library/page"), "/metrics"],
  ["/settings/library/playground", () => import("./settings/library/playground/page"), "/metrics"],
  ["/themes", () => import("./themes/page"), "/metrics"],
  ["/connectors", () => import("./connectors/page"), "/settings/deliveries"],
];

describe("Workspace pages for a Guest", () => {
  beforeEach(() => { actor.role = "guest"; });
  for (const [path, load, to] of PAGES) {
    it(`${path} sends a Guest to ${to}`, async () => {
      const page = (await load()).default;
      await expect(page({ searchParams: Promise.resolve({}) } as never)).rejects.toThrow(`REDIRECT ${to}`);
    });
  }
});
