// A Showcase Visit's one-time link is used by a post only (GLOSSARY: Showcase Visit): a GET, which is all a mail scanner or a link
// preview sends, uses nothing up, and a post with no good link goes to the sign-in page without a cookie.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

const enter = vi.fn(async () => null);
vi.mock("@ziffr/core/showcase-visit", () => ({ enterShowcase: enter }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ demoOnly: () => false, DEMO_COOKIE: "ziffr-demo", SHOWCASE_COOKIE: "ziffr-showcase" }));
vi.mock("@/lib/viewer", () => ({ WORKSPACE_COOKIE: "ziffr-workspace" }));

describe("a Showcase Visit's link", () => {
  it("is used by POST only, and a failed post sets nothing", async () => {
    const route = await import("./route");
    expect(Object.keys(route).sort()).toEqual(["POST"]);
    const post = (body: string) => route.POST(new Request("http://localhost:3000/showcase/enter/go", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body }) as never);
    const res = await post(`t=${"A".repeat(43)}`);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain("/login?failed=1");
    expect(res.headers.get("set-cookie")).toBeNull();
    // A body over 1 KB is never read as a link.
    await post(`t=${"A".repeat(5000)}`);
    expect(enter).toHaveBeenLastCalledWith(null);
  });
  it("is never used by the page that a scanner fetches", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    expect(readFileSync(join(here, "../page.tsx"), "utf8")).not.toContain("enterShowcase");
  });
});
