// Guards for saved analyses over Offered Metrics (spec 0100 decisions 13 and 14, ticket 7), read from the source so a new caller cannot slip in.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const files = readdirSync(__dirname).filter((f) => f.endsWith(".ts") && !/\.test\.ts$/.test(f));
const read = (f: string) => readFileSync(`${__dirname}/${f}`, "utf8");
const mentioning = (needle: string) => files.filter((f) => read(f).includes(needle)).sort();

describe("the one function that may return a reduced result", () => {
  it("is reduceSlots, called only by the Method picker, and only its own file words the count", () => {
    expect(mentioning("reduceSlots(")).toEqual(["analysis-picker.ts", "offered-saved-analysis.ts", "pinned-analysis.ts"]);
    expect(mentioning("inputsUsedNote(")).toEqual(["analysis-picker.ts", "pinned-analysis.ts"]);
    expect(mentioning("inputs used.")).toEqual(["offered-saved-analysis.ts"]);
  });
  it("is reached in the picker only after the person's own canvas rows were checked, and only for a saved run", () => {
    const src = read("analysis-picker.ts");
    const at = src.indexOf("reduceSlots(entry.slots");
    expect(at).toBeGreaterThan(src.indexOf("offeredOnMyCanvas(actor, missing)"));
    expect(src.slice(at - 400, at)).toContain("opts.saved");
  });
});

describe("a pinned analysis", () => {
  it("drops an input only when its own tile says the Offer ended, which offeredTiles sets for a member alone (never a Guest, key, link or Snapshot copy)", () => {
    // readPinned reduces slots only for the ids it is given; the screen builds that set from `no_longer_available` tiles and nothing else.
    const body = readFileSync(`${__dirname}/../../../apps/web/src/views/analysis-body.tsx`, "utf8");
    const at = body.indexOf("droppable");
    expect(at).toBeGreaterThan(-1);
    expect(body.match(/new Set\(/g)?.length).toBe(1);
    expect(body.slice(body.indexOf("new Set(") - 300, body.indexOf("new Set(") + 200)).toContain('state === "no_longer_available"');
  });
});

describe("a key's creator", () => {
  it("is made by creatorOf of actor.ts alone: no module defines its own or builds an Actor from a key by hand", () => {
    const own = files.filter((f) => f !== "actor.ts" && /^(export )?const (creatorOf|asCreator)\s*=\s*\(/m.test(read(f)));
    expect(own).toEqual([]);
    const byHand = files.filter((f) => f.startsWith("api") && /personId: actor\.personId, workspaceId: [\w.]+, role: actor\.role \}/.test(read(f)));
    expect(byHand).toEqual([]);
    expect(read("actor.ts")).toContain("role: actor.role, viaKey: true");
  });
});
