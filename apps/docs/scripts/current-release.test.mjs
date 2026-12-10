// The newest release is the highest vX.Y.Z tag, and the line says nothing when there is none.
import assert from "node:assert/strict";
import { test } from "node:test";
import { releaseLine, releaseTags } from "./current-release.mjs";

test("the newest release is the highest number, not the last in the alphabet", () => {
  assert.deepEqual(releaseTags(["v0.9.0", "v0.34.1", "v0.34.0", "v0.10.0", "latest", "v1.0.0-rc1", "v2"]), ["v0.34.1", "v0.34.0", "v0.10.0", "v0.9.0"]);
});

test("the line carries the number, the date and the notes link, or nothing", () => {
  assert.equal(releaseLine(null), "");
  assert.equal(releaseLine({ version: "0.34.0", date: "2026-12-10", notes: "https://github.com/ziffr/ziffr/releases/tag/v0.34.0" }),
    "**Current release: 0.34.0**, released 2026-12-10. [Release notes](https://github.com/ziffr/ziffr/releases/tag/v0.34.0).");
});
