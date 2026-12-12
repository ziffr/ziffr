/** The old Pack addresses still work: each redirects for good to its Starter Kit address (spec 0113, ticket 5). */
import { describe, expect, it } from "vitest";
import config from "../next.config";

/** What Next does with a request path: the first matching redirect, `:path*` filled in. */
async function redirectOf(path: string) {
  for (const r of await config.redirects!()) {
    const star = r.source.endsWith("/:path*");
    const base = star ? r.source.slice(0, -"/:path*".length) : r.source;
    if (path === base) return { to: r.destination.replace("/:path*", ""), permanent: r.permanent };
    if (star && path.startsWith(`${base}/`)) return { to: r.destination.replace(":path*", path.slice(base.length + 1)), permanent: r.permanent };
  }
  return null;
}

describe("the old Pack addresses", () => {
  const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
  it.each([
    ["/settings/packs", "/settings/starter-kits"],
    ["/settings/packs/new", "/settings/starter-kits/new"],
    [`/settings/packs/drafts/${ID}`, `/settings/starter-kits/drafts/${ID}`],
    [`/settings/packs/drafts/${ID}/publish/send`, `/settings/starter-kits/drafts/${ID}/publish/send`],
    ["/metrics/new/from-pack", "/metrics/new/from-starter-kit"],
  ])("%s moves for good to %s", async (old, now) => {
    expect(await redirectOf(old)).toEqual({ to: now, permanent: true });
  });

  it("only ever point to a fixed address of this app", async () => {
    for (const r of await config.redirects!()) expect(r.destination).toMatch(/^\/[a-z]/);
  });
});
