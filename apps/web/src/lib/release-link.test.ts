// The release link: only a release number gets one, and only the number and the link come out.
import { describe, expect, it } from "vitest";
import { releaseNotesUrl, runningRelease } from "./release-link";

describe("release link", () => {
  it("links the notes of a release", () => {
    expect(runningRelease({ ZIFFR_VERSION: "0.34.0" })).toEqual({ version: "0.34.0", notes: "https://github.com/ziffr/ziffr/releases/tag/v0.34.0" });
  });
  it("names nothing for a build that is no release", () => {
    for (const v of [undefined, "", "dev", "main-abc123", "0.34", "v0.34.0", "0.34.0\n<script>", "0.34.0-rc1"]) expect(runningRelease({ ZIFFR_VERSION: v })).toBeNull();
    expect(releaseNotesUrl(null)).toBeNull();
  });
});
