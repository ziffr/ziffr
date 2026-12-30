// The file a Pack Draft is handed over as (spec 0073, ticket 9; GLOSSARY: Pack Draft): Ziffr sets the id, the version,
// the lowest format and the Ziffr it needs.
import { NEXT_SINCE } from "@ziffr/pack";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { flowRef } from "@ziffr/pack/carried-flows";
import { TAGS_SINCE } from "@ziffr/pack/pack-tag";
import { THEME_3_SINCE } from "@ziffr/pack/theme-file";
import { checkPack } from "./pack";
import { holdToContent } from "./pack-export";
import type { Doc } from "./pack-draft-items";
import { nextPackVersion, preparedPackFile } from "./pack-draft-publish";
import { STANDARD_THEMES } from "./standard-themes";
import { repoFile } from "./test/repo-file";
import { withoutKitGoals } from "./test/without-goals";
import { themeToFile } from "./theme-file";

// Without whom it is for and without its Goal: Ziffr's own kits say “Any” and bring a Rating, which each raise the minimum
// these cases are about.
const doc = (name: string) => {
  const d = JSON.parse(readFileSync(repoFile(`packs/${name}.pack.json`), "utf8")) as Doc;
  delete d.audience;
  return withoutKitGoals(d);
};

// A kit's deck asks for a later Ziffr than its tags do, which would hide what a case is about.
const withoutDecks = (name: string) => {
  const d = doc(name);
  delete d.contents.decks;
  return d;
};

describe("the next version", () => {
  const published = { id: "someone/pack", version: "2.3.4", parts: ["metrics:a", "positions:boss"] };
  it("starts at 1.0.0", () => expect(nextPackVersion(undefined, ["metrics:a"])).toBe("1.0.0"));
  it("raises the major number when something is gone, even if something is new", () => expect(nextPackVersion(published, ["metrics:a", "metrics:b"])).toBe("3.0.0"));
  it("raises the minor number when something is added", () => expect(nextPackVersion(published, ["metrics:a", "positions:boss", "repeats:team"])).toBe("2.4.0"));
  it("raises the patch number otherwise", () => expect(nextPackVersion(published, ["positions:boss", "metrics:a"])).toBe("2.3.5"));
});

describe("what a Pack's content asks of its file", () => {
  const pack = (change: object) => ({ format: "ziffr.pack/1", ziffr: ">=0.11", contents: {}, ...change });
  it.each([
    ["nothing new", {}, "ziffr.pack/1", ">=0.11"],
    ["Pack Tags raise the Ziffr and keep the format", { tags: ["Sales"] }, "ziffr.pack/1", ">=0.22"],
    ["a later minimum stays", { tags: ["Sales"], ziffr: ">=1.0" }, "ziffr.pack/1", ">=1.0"],
    ["a widget and Pack Tags", { tags: ["Sales"], contents: { widgets: [{}] } }, "ziffr.pack/4", ">=0.22"],
    ["steps to finish outside Ziffr need the newest format", { setUp: { next: [{ text: "Do it." }] }, contents: { widgets: [{}] } }, "ziffr.pack/5", ">=0.34"],
  ])("%s", (_name, change, format, ziffr) => {
    const held = pack(change);
    holdToContent(held);
    expect(held).toMatchObject({ format, ziffr });
  });
});

describe("the prepared file", () => {
  it("is under no handle at 1.0.0 before the first publish, and passes the checks", () => {
    const prepared = preparedPackFile({ ...doc("finance"), id: "someone/else", version: "9.9.9" });
    expect(prepared).toMatchObject({ id: "unpublished/finance", version: "1.0.0" });
    expect(checkPack(prepared.file).ok).toBe(true);
    expect(JSON.parse(prepared.file)).toMatchObject({ id: "unpublished/finance", version: "1.0.0" });
  });
  it("lists exactly the flows that travel with it, and never ones the draft's file carried", () => {
    const carried = { ...doc("finance"), flows: [{ file: "old.json", sha256: "0".repeat(64) }] } as unknown as Doc;
    expect(JSON.parse(preparedPackFile(carried).file).flows).toBeUndefined();
    const flows = [{ file: "weekly.json", text: "{}" }];
    const { file } = preparedPackFile(carried, undefined, undefined, flows);
    expect(JSON.parse(file)).toMatchObject({ format: "ziffr.pack/9", ziffr: ">=0.59", flows: [{ file: "weekly.json", sha256: flowRef(flows[0]).sha256 }] });
    expect(checkPack(file).ok).toBe(true);
  });
  it("takes the lowest format its content fits", () => {
    const bare = { format: "ziffr.pack/3", id: "unpublished/bare", name: "Bare", version: "1.0.0", summary: "One number.", author: { name: "Someone" }, license: "CC-BY-4.0" } as const;
    const metrics = doc("finance").contents.metrics!.slice(0, 1).map((m) => ({ key: m.key, metric: (m as unknown as { metric: unknown }).metric }));
    const { file } = preparedPackFile({ ...bare, contents: { metrics } } as unknown as Doc);
    expect(JSON.parse(file)).toMatchObject({ format: "ziffr.pack/1", ziffr: ">=0.12" });
  });
  it("asks for the first Ziffr that reads a ziffr.theme/3 Theme when it holds one", () => {
    const { tokens, slides } = STANDARD_THEMES[0];
    const theme = themeToFile("Light", tokens, slides);
    const { file } = preparedPackFile({ ...doc("finance"), ziffr: ">=0.12", contents: { ...doc("finance").contents, themes: [{ key: "light", theme }] } } as Doc);
    expect(theme.format).toBe("ziffr.theme/3");
    expect(JSON.parse(file).ziffr).toBe(`>=${THEME_3_SINCE}`);
    expect(checkPack(file).ok).toBe(true);
  });
  it("writes ziffr.pack/5 only for a Pack with steps to finish outside Ziffr, and keeps them", () => {
    const steps = [{ text: "Add the file to your repository.", link: "https://example.com/help", copy: "name: send" }];
    const { file } = preparedPackFile({ ...doc("workspace-usage"), ziffr: ">=0.12", setUp: { line: "Sets it up.", happens: ["It runs."], next: steps } } as Doc);
    expect(JSON.parse(file)).toMatchObject({ format: "ziffr.pack/5", ziffr: `>=${NEXT_SINCE}`, setUp: { next: steps } });
    expect(checkPack(file).ok).toBe(true);
  });
  it("asks for the first Ziffr that reads Pack Tags when it has some", () => {
    const { file } = preparedPackFile({ ...withoutDecks("workspace-usage"), ziffr: ">=0.12", tags: ["Finance"] });
    expect(JSON.parse(file)).toMatchObject({ tags: ["Finance"], ziffr: `>=${TAGS_SINCE}` });
    expect(checkPack(file).ok).toBe(true);
  });
});

describe("What's New on a Hand-over", () => {
  const published = { id: "ada/kit", version: "1.0.0", parts: [] as string[] };
  const draft = { ...doc("finance"), ziffr: ">=0.12" } as Doc;
  it("goes into an update on one line and sets the minimum", () => {
    const { file } = preparedPackFile(draft, published, "  Two more\n numbers. ");
    expect(JSON.parse(file)).toMatchObject({ whatsNew: "Two more numbers.", ziffr: ">=0.56" });
  });
  it("is never taken from the draft's file, nor sent with a first version", () => {
    const old = { ...draft, whatsNew: "Old words." } as Doc;
    expect(JSON.parse(preparedPackFile(old, published).file).whatsNew).toBeUndefined();
    expect(JSON.parse(preparedPackFile(draft, undefined, "Hello.").file).whatsNew).toBeUndefined();
  });
  it("refuses an address, markup and too many characters", () => {
    for (const bad of ["See www.example.com", "<b>new</b>", "a".repeat(501)]) expect(() => preparedPackFile(draft, published, bad)).toThrow(/What’s new/);
  });
});
