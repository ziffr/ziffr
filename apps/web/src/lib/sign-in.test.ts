// Where signing in may lead (ADR 0003): a path of this site.
import { describe, expect, it } from "vitest";
import { safeNext } from "./sign-in";

describe("where to go after signing in", () => {
  it("keeps a path of this site, with its query and fragment", () => {
    for (const path of ["/", "/dashboards", "/metrics/1?period=2026-12#history", "/invite/abc"]) expect(safeNext(path)).toBe(path);
  });

  it("is the start page for anything else", () => {
    const others = [
      null, undefined, "", "dashboards", "https://elsewhere.example", "//elsewhere.example", "/\\elsewhere.example",
      "/a\\b", "/\t/elsewhere.example", "/\n/elsewhere.example", "/\r\n/elsewhere.example", "/dash\tboards", "/\u0000", "/..//elsewhere.example",
      "/.//elsewhere.example",
    ];
    for (const next of others) expect(safeNext(next), JSON.stringify(next)).toBe("/");
  });
});
