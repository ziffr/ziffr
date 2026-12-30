// "Connect your GitHub repository" (spec 0144; GLOSSARY: Starter Kit, Metric): the tick-list and the kit agree.
import { describe, expect, it } from "vitest";
import { GITHUB_GROUPS } from "./github-connect";
import { bundledPacks } from "./included-packs";

describe("the tick-list", () => {
  it("offers every number of the GitHub repository Starter Kit, once", () => {
    const kit = bundledPacks().get("ziffr/github-repository")!.pack.contents.metrics!.map((m) => m.key);
    expect(GITHUB_GROUPS.flatMap((g) => g.keys).sort()).toEqual(kit.sort());
  });
});
