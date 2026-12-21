// The cards of Ziffr's own Packs (GLOSSARY: Pack, Sample Data): who gets them, and that each has a picture to draw.
import { afterAll, describe, expect, it } from "vitest";
import { listIncludedPackCards } from "./included-pack-cards";
import { listIncludedPacks } from "./included-packs";
import { workspace } from "./test/db-fixtures";

let done: (() => Promise<void>) | undefined;
afterAll(() => done?.());

describe("listIncludedPackCards", () => {
  it("answers an Owner with a picture for every listed Pack, and nobody else", async () => {
    const w = await workspace();
    done = w.cleanup;
    const [owner, member, guest] = [await w.person("owner"), await w.person("member"), await w.person("guest")];
    const as = w.actor(owner, "owner");
    const cards = await listIncludedPackCards(as);
    expect(cards.map((c) => c.id)).toEqual((await listIncludedPacks(as)).map((c) => c.id));
    expect(cards.filter((c) => !c.drawing.picture).map((c) => c.id)).toEqual([]);
    console.log("bytes", JSON.stringify(cards).length);
    expect(await listIncludedPackCards(w.actor(member, "member"))).toEqual([]);
    expect(await listIncludedPackCards(w.actor(guest, "guest"))).toEqual([]);
  });
});
