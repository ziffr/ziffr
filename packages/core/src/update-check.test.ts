import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as admins from "./installation-admins";
import * as settings from "./settings-in-effect";
import { forgetLatestRelease, isNewerRelease, latestRelease, releaseInAddress, updateCommand, updateNotice, LATEST_RELEASE_URL } from "./update-check";

const answer = (location: string) => vi.fn(async () => new Response(null, { status: 302, headers: { location } })) as unknown as typeof fetch;
const tag = (v: string) => `https://github.com/ziffr/ziffr/releases/tag/v${v}`;
const server = { ZIFFR_VERSION: "0.54.0" };

beforeEach(() => {
  forgetLatestRelease();
  vi.spyOn(settings, "settingsInEffectStrict").mockResolvedValue({});
  vi.spyOn(admins, "isInstallationAdmin").mockImplementation(async (a) => a.personId === "admin");
});
afterEach(() => vi.restoreAllMocks());

/** Asks once and waits for the answer, as the second page view would find it. */
async function heard(ask: typeof fetch) {
  await latestRelease(ask).refreshed;
}

describe("what is read from GitHub", () => {
  it("takes a plain version from Ziffr's own release address and nothing else", () => {
    expect(releaseInAddress(tag("1.2.3"))).toBe("1.2.3");
    for (const bad of [null, "", tag("1.2.3-rc1"), tag("1.2.3; rm -rf /"), "https://evil.example/releases/tag/v9.9.9", "https://github.com/ziffr/ziffr/releases"]) expect(releaseInAddress(bad)).toBeNull();
  });

  it("compares by number, not by text", () => {
    expect(isNewerRelease("0.100.0", "0.99.0")).toBe(true);
    expect(isNewerRelease("0.54.0", "0.54.0")).toBe(false);
    expect(isNewerRelease("0.9.0", "0.10.0")).toBe(false);
  });

  it("asks at most once a day, sends nothing but the request, and stays silent on failure", async () => {
    const ask = vi.fn(async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    await latestRelease(ask, 0).refreshed;
    await latestRelease(ask, 60_000).refreshed;
    expect(ask).toHaveBeenCalledTimes(1);
    const later = answer(tag("0.55.0"));
    await latestRelease(later, 25 * 3_600_000).refreshed;
    expect(later).toHaveBeenCalledWith(LATEST_RELEASE_URL, expect.not.objectContaining({ headers: expect.anything() }));
    expect(latestRelease(later, 25 * 3_600_000).latest).toBe("0.55.0");
  });
});

describe("updateNotice", () => {
  it("gives an Installation Admin the command and everyone else none", async () => {
    await heard(answer(tag("0.55.0")));
    const admin = await updateNotice({ personId: "admin" }, server);
    expect(admin).toMatchObject({ latest: "0.55.0", running: "0.54.0", notesUrl: tag("0.55.0") });
    expect(admin!.admin!.command).toContain("update.sh");
    expect((await updateNotice({ personId: "someone" }, server))!.admin).toBeNull();
  });

  it("tells a signed-out caller nothing", async () => {
    await heard(answer(tag("0.55.0")));
    expect(await updateNotice({ personId: "" }, server)).toBeNull();
  });

  it("says nothing when nothing is newer", async () => {
    await heard(answer(tag("0.54.0")));
    expect(await updateNotice({ personId: "admin" }, server)).toBeNull();
  });

  it("never asks on hosted Ziffr, on a build that is no release, or when switched off", async () => {
    const ask = answer(tag("0.55.0"));
    expect(await updateNotice({ personId: "admin" }, { ...server, ZIFFR_CLOUD_KEY: "k".repeat(40) }, ask)).toBeNull();
    expect(await updateNotice({ personId: "admin" }, { ZIFFR_VERSION: "main-abc123" }, ask)).toBeNull();
    vi.spyOn(settings, "settingsInEffectStrict").mockResolvedValue({ ZIFFR_UPDATE_CHECK: "false" });
    expect(await updateNotice({ personId: "admin" }, server, ask)).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it("does not ask GitHub when the switch cannot be read", async () => {
    vi.spyOn(settings, "settingsInEffectStrict").mockRejectedValue(new Error("The Installation Settings could not be read."));
    const ask = answer(tag("0.55.0"));
    expect(await updateNotice({ personId: "admin" }, server, ask)).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it("names the command of each kind of install", () => {
    expect(updateCommand("developer").command).toContain("dev-stack.sh && sh dev-stack.sh");
    expect(updateCommand("partner-starter").command).toBe("./update");
    expect(updateCommand(undefined).command).toContain("sh update.sh");
    expect(updateCommand("anything else").kind).toBe("server");
  });
});
