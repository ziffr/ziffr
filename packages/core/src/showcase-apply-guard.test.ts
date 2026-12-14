// The pure rules of an apply's request (GLOSSARY: Showcase Version; spec 0102 ticket 5): its shape, the linked-Showcase rule and the
// expectLive sentence.
import { describe, expect, it } from "vitest";
import { expectLiveRefusal, linkedRefusal, readApplyAsk } from "./showcase-apply-guard";

const git = { kind: "git", repository: "orion/showcases", commit: "9f3c2ab", ref: "main" };

describe("readApplyAsk", () => {
  it("takes nothing, expectLive as a number or null, and a git source (always stated)", () => {
    expect(readApplyAsk(undefined)).toEqual({ ok: true, ask: {} });
    expect(readApplyAsk({ expectLive: 3 })).toMatchObject({ ok: true, ask: { expectLive: 3 } });
    expect(readApplyAsk({ expectLive: null })).toMatchObject({ ok: true, ask: { expectLive: null } });
    expect(readApplyAsk({ source: git })).toMatchObject({ ok: true, ask: { source: { repository: "orion/showcases" }, provenance: "stated" } });
  });
  it("refuses unknown fields, odd numbers and badly written sources", () => {
    for (const bad of [{ x: 1 }, { expectLive: 0 }, { expectLive: 1.5 }, { expectLive: "3" }, { expectLive: 2e9 }, [], "x",
      { source: { ...git, kind: "cli" } }, { source: { ...git, repository: "no-slash" } }, { source: { ...git, commit: "xyz" } }, { source: { ...git, ref: "a\nb" } }, { source: "x" }]) {
      expect(readApplyAsk(bad).ok, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("linkedRefusal", () => {
  it("lets an unlinked Showcase take anything and a linked one only its own repository", () => {
    expect(linkedRefusal(null, undefined)).toBeNull();
    expect(linkedRefusal(null, git as never)).toBeNull();
    expect(linkedRefusal("orion/showcases", git as never)).toBeNull();
    expect(linkedRefusal("orion/showcases", { ...git, repository: "other/repo" } as never)).toMatch(/orion\/showcases/);
    expect(linkedRefusal("orion/showcases", undefined)).toMatch(/orion\/showcases/);
  });
});

describe("expectLiveRefusal", () => {
  it("is quiet when nothing is expected or the number is right, and a sentence otherwise", () => {
    expect(expectLiveRefusal(undefined, 4)).toBeNull();
    expect(expectLiveRefusal(4, 4)).toBeNull();
    expect(expectLiveRefusal(null, null)).toBeNull();
    expect(expectLiveRefusal(2, 4)).toContain("expected Version 2");
    expect(expectLiveRefusal(null, 4)).toContain("Version 4 is live");
  });
});
