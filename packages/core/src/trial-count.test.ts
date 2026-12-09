// Trial: the count of started trials goes out only where an operator set an address, and never breaks making a Workspace.
import { afterEach, describe, expect, it, vi } from "vitest";
import { countTrialStarted } from "./trial-count";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("countTrialStarted", () => {
  it("sends nothing without an address (every self-hosted Installation)", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ZIFFR_STATS_URL", "");
    vi.stubEnv("ZIFFR_SITE_URL", "https://app.example.net");
    await countTrialStarted();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends nothing when the Installation's own address is unknown", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ZIFFR_STATS_URL", "https://stats.example.net/api/event");
    vi.stubEnv("ZIFFR_SITE_URL", "");
    await countTrialStarted();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the event's name and this Installation's address only", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ZIFFR_STATS_URL", "https://stats.example.net/api/event");
    vi.stubEnv("ZIFFR_SITE_URL", "https://app.example.net");
    await countTrialStarted();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://stats.example.net/api/event");
    expect(JSON.parse(init.body)).toEqual({ name: "Trial Started", url: "https://app.example.net/trial-started", domain: "app.example.net" });
  });

  it("does not throw when the statistics are down or an address is wrong", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    vi.stubEnv("ZIFFR_STATS_URL", "https://stats.example.net/api/event");
    vi.stubEnv("ZIFFR_SITE_URL", "https://app.example.net");
    await expect(countTrialStarted()).resolves.toBeUndefined();
    vi.stubEnv("ZIFFR_SITE_URL", "not an address");
    await expect(countTrialStarted()).resolves.toBeUndefined();
  });
});
