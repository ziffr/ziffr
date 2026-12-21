// The browser's batched Goals read (goals-ask.ts): asks made in the same moment travel in ONE request, and each gets its own answer or its own failure.
import { afterEach, describe, expect, it, vi } from "vitest";
import { askGoals } from "./goals-ask";

afterEach(() => vi.unstubAllGlobals());

describe("askGoals", () => {
  it("sends the asks of one moment as one request and gives each its own answer", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([{ facts: { a: 1 } }, { error: "refused" }, { facts: { c: 3 } }])));
    vi.stubGlobal("fetch", fetchMock);
    const [a, b, c] = await Promise.allSettled([askGoals("goals-overview", "all=1"), askGoals("goals-changes", "ids=1,2"), askGoals("goals-heatmap", "all=1&period=week")]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL((fetchMock.mock.calls[0] as unknown as [string])[0], "http://x");
    expect(url.pathname).toBe("/api/canvas/goals");
    expect(JSON.parse(url.searchParams.get("q")!)).toEqual([{ kind: "goals-overview", query: "all=1" }, { kind: "goals-changes", query: "ids=1,2" }, { kind: "goals-heatmap", query: "all=1&period=week" }]);
    expect(a).toEqual({ status: "fulfilled", value: { a: 1 } });
    expect(b.status).toBe("rejected");
    expect(c).toEqual({ status: "fulfilled", value: { c: 3 } });
  });

  it("fails every ask of a request that the server refused", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 403 })));
    const out = await Promise.allSettled([askGoals("goals-overview", "all=1"), askGoals("goals-changes", "all=1")]);
    expect(out.map((o) => o.status)).toEqual(["rejected", "rejected"]);
  });
});
