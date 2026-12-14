// What a Showcase Admin may type into a Trust (spec 0102 ticket 8a): every value is outside input, so each is checked by shape.
import { describe, expect, it } from "vitest";
import { checkShowcaseTrust, type ShowcaseTrustInput } from "./showcase-trusts";

const good: ShowcaseTrustInput = { repository: "orion-studio/showcases", repositoryId: 123, ownerId: 456, refs: ["refs/heads/main"], workflow: ".github/workflows/showcase.yml@refs/heads/main" };
const refuses = (change: Partial<ShowcaseTrustInput>) => expect(() => checkShowcaseTrust({ ...good, ...change })).toThrow();

describe("checkShowcaseTrust", () => {
  it("takes the example of the spec and fills the defaults", () => {
    expect(checkShowcaseTrust({ ...good, environment: "showcase-live", preview: true })).toEqual({
      repository: "orion-studio/showcases", repositoryId: 123, ownerId: 456, refs: ["refs/heads/main"], workflow: ".github/workflows/showcase.yml@refs/heads/main", environment: "showcase-live", preview: true, maxPreviews: 3,
    });
    expect(checkShowcaseTrust(good)).toMatchObject({ environment: null, preview: false, maxPreviews: 3 });
  });
  it("refuses a repository that is not owner/name", () => {
    for (const repository of ["showcases", "a/b/c", "../x/y", "o/ n", "o/n\n", "", 5, null, "-o/n", `${"a".repeat(40)}/n`]) refuses({ repository });
  });
  it("needs both numeric ids, whole and positive", () => {
    for (const bad of [undefined, 0, -1, 1.5, "123", Number.NaN, 2 ** 53, Infinity]) { refuses({ repositoryId: bad }); refuses({ ownerId: bad }); }
  });
  it("takes exact branches only: no star, no tag, no traversal, at most five", () => {
    for (const refs of [[], "refs/heads/main", ["refs/heads/*"], ["refs/tags/v1"], ["main"], ["refs/heads/a..b"], ["refs/heads/a//b"], ["refs/heads/a/"], ["refs/heads/a.lock"], ["refs/heads/a b"], [5],
      ["refs/heads/a", "refs/heads/b", "refs/heads/c", "refs/heads/d", "refs/heads/e", "refs/heads/f"]]) refuses({ refs });
    expect(checkShowcaseTrust({ ...good, refs: ["refs/heads/main", "refs/heads/main", "refs/heads/release/1.0"] }).refs).toEqual(["refs/heads/main", "refs/heads/release/1.0"]);
  });
  it("needs one workflow file in .github/workflows with its branch", () => {
    for (const workflow of ["showcase.yml@refs/heads/main", ".github/workflows/showcase.yml", ".github/workflows/../x.yml@refs/heads/main", ".github/workflows/a/b.yml@refs/heads/main", ".github/workflows/a.txt@refs/heads/main",
      ".github/workflows/a.yml@refs/tags/v1", ".github/workflows/a.yml@refs/heads/*", ".github/workflows/a.yml@refs/heads/a..b", ".github/workflows/a.yml@refs/heads/main\n", 5]) refuses({ workflow });
  });
  it("bounds the environment and the preview settings", () => {
    for (const environment of ["", "a b", "x".repeat(61), "a\nb", 5]) refuses({ environment });
    for (const maxPreviews of [0, 11, 1.5, "3", Number.NaN]) refuses({ maxPreviews });
    refuses({ preview: "yes" });
    expect(checkShowcaseTrust({ ...good, maxPreviews: 10 }).maxPreviews).toBe(10);
  });
  it("answers a body that is not an object with a refusal, not a crash", () => {
    expect(() => checkShowcaseTrust(null as never)).toThrow();
    expect(() => checkShowcaseTrust(undefined as never)).toThrow();
  });
});
