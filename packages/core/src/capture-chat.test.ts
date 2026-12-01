// What a button under a chat's answer may carry (spec 0077; GLOSSARY: Quick add, Kept Message): only the exact
// patterns are read, since what a press carries is untrusted.
import { describe, expect, it } from "vitest";
import { readCapturePress } from "./capture-chat";

const kept = "AAAAAAAAQACAAAAAAAAAAQ";

describe("a Yes button's data", () => {
  it("names a part of one or two digits", () => {
    for (const part of [0, 9, 10, 99]) {
      expect(readCapturePress(`n:${kept}:${part}:0a1b2c3d`)).toEqual({ kind: "create", keptId: "00000000-0000-4000-8000-000000000001", part, check: "0a1b2c3d" });
    }
  });

  it("is nothing unless it fits exactly", () => {
    const good = `n:${kept}:0:0a1b2c3d`;
    for (const bad of [
      `n:${kept}:100:0a1b2c3d`, `n:${kept}::0a1b2c3d`, `n:${kept}:-1:0a1b2c3d`, `n:${kept.slice(1)}:0:0a1b2c3d`, `n:${kept}:0:0A1B2C3D`,
      `n:${kept}:0:0a1b2c3`, `${good}:1`, `${good}\n`, ` ${good}`, `x${good}`,
    ]) expect(readCapturePress(bad), bad).toBeNull();
  });
});
