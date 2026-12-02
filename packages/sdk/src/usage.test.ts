// The SDK's Usage calls send what the API takes (ticket #1728), checked against a recording fetch.
import { describe, expect, it } from "vitest";
import { Ziffr } from "./index";

describe("usage calls", () => {
  it("ask /usage and /installation/usage with the range and return the figures", async () => {
    const paths: string[] = [];
    const fetch: typeof globalThis.fetch = async (input) => {
      const url = new URL(String(input));
      paths.push(url.pathname + url.search);
      const body = url.pathname.endsWith("/installation/usage") ? { days: [{ day: "2026-11-19", workspaces: 2, withheld: [] }] } : { days: [], state: { day: "2026-11-19" }, withheld: ["workspace_values"] };
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    };
    const ziffr = new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", fetch });
    expect((await ziffr.usage({ from: "2026-11-01", to: "2026-11-19" })).withheld).toEqual(["workspace_values"]);
    expect((await ziffr.installationUsage())[0]?.workspaces).toBe(2);
    expect(paths).toEqual(["/api/v1/usage?from=2026-11-01&to=2026-11-19", "/api/v1/installation/usage"]);
  });
});
