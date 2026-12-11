// The Partner's one-time link is used by a post only (GLOSSARY: Showcase Partner): a GET, which is all a mail scanner or a link
// preview sends, uses nothing up, and a post with no good link goes back to the page with the one line.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

const enter = vi.fn(async () => null);
vi.mock("@ziffr/core/showcase-partner-signin", () => ({ enterPartnerScreen: enter }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ demoOnly: () => false, SHOWCASE_COOKIE: "ziffr-showcase" }));
vi.mock("@/lib/showcase-partner", () => ({ PARTNER_COOKIE: "ziffr-showcase-partner", PARTNER_COOKIE_PATH: "/showcase/partner" }));

describe("the Partner's link", () => {
  it("is used by POST only, and a failed post says nothing of why", async () => {
    const route = await import("./route");
    expect(Object.keys(route).sort()).toEqual(["POST"]);
    const post = (body: string) => route.POST(new Request("http://localhost:3000/showcase/partner/enter/go", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body }) as never);
    const res = await post(`t=${"A".repeat(43)}`);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain("/showcase/partner/enter?failed=1");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(enter).toHaveBeenCalledTimes(1);
    // A body over 1 KB is never read as a link, whatever its headers say.
    const big = await post(`t=${"A".repeat(5000)}`);
    expect(big.headers.get("location")).toContain("failed=1");
    expect(enter).toHaveBeenLastCalledWith(null);
  });
  it("is never used by the page that a scanner fetches", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    for (const f of ["../page.tsx", "../enter-form.tsx"]) expect(readFileSync(join(here, f), "utf8")).not.toContain("enterPartnerScreen");
  });
});
