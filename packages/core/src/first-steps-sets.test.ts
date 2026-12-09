// Which ready-made sets First Steps offers (spec 0067; GLOSSARY: First Steps, Pack): the order it is given is kept, three
// of Ziffr's own Packs are no start, each reason is said in the words of the pick or
// Profile answer it comes from, and every offered Pack has a dashboard to show.
import { describe, expect, it } from "vitest";
import { offeredSets } from "./first-steps-sets";
import { bringsOf, bundledPacks, type RecommendedPack } from "./included-packs";
import type { Reason } from "./pack-ranking";

const all = (because: Record<string, Reason[]> = {}): RecommendedPack[] => [...bundledPacks().values()].map(({ id, pack }) => ({
  id, name: pack.name, summary: pack.summary, logo: null, brings: bringsOf(pack), because: because[id] ?? [], suggested: false, installed: false, installId: null, needsOwner: false,
}));
const ids = (list: { id: string }[]) => list.map((s) => s.id);
const LEFT_OUT = ["ziffr/board-meeting", "ziffr/workspace-usage", "ziffr/ziffr-operations", "ziffr/github-repository"];

describe("offeredSets", () => {
  it("offers every one of Ziffr's own Packs but the four that are no start, in the order given", () => {
    const given = all().reverse();
    expect(ids(offeredSets(given))).toEqual(ids(given).filter((id) => !LEFT_OUT.includes(id)));
    expect(offeredSets(given)).toHaveLength(bundledPacks().size - LEFT_OUT.length);
  });
  it("says of each set what setting it up does, in the Pack's own sentence", () => {
    for (const s of offeredSets(all())) expect(s.summary, s.id).toBe(bundledPacks().get(s.id)!.pack.setUp!.line);
  });
  it("offers the Sports club among them", () => {
    expect(ids(offeredSets(all()))).toContain("ziffr/sports-club");
  });
  it("counts the metrics and says why a set fits, naming the two reasons that count most", () => {
    const sets = offeredSets(all({ "ziffr/online-shop": ["industry", "function", "segment"], "ziffr/sales": ["segment"], "ziffr/finance": ["employeeBand", "revenueBand"], "ziffr/people": ["country"] }));
    const of = (id: string) => sets.find((s) => s.id === id)!;
    expect(of("ziffr/online-shop").match).toBe("Matches your industry and area");
    expect(of("ziffr/sales").match).toBe("Matches your customers");
    expect(of("ziffr/finance").match).toBe("Matches your size and revenue");
    expect(of("ziffr/people").match).toBe("Matches your country");
    expect(of("ziffr/agency").match).toBeNull();
    expect(of("ziffr/sales").metrics).toBe(bundledPacks().get("ziffr/sales")!.pack.contents.metrics!.length);
  });
  it("carries no more than the list shows", () => {
    expect(Object.keys(offeredSets(all())[0]).sort()).toEqual(["dashboards", "id", "match", "metrics", "name", "summary"]);
  });
  it("offers only Packs with a dashboard to show", () => {
    for (const s of offeredSets(all())) expect(bundledPacks().get(s.id)!.pack.contents.dashboards?.length, s.id).toBeGreaterThan(0);
  });
});
