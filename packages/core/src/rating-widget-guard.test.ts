// The Goal tile needs a plan with Ratings and Goals when a Rating is newly added to it (spec 0122, section Paid); no database here.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Refused } from "./actor";

const access = vi.hoisted(() => ({ value: false }));
vi.mock("./feature-access", () => ({ featureAccess: async () => ({ value: access.value }) }));
vi.mock("./db", () => ({ db: () => ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ in: async (_c: string, ids: number[]) => ({ data: ids.map((id) => ({ id })), error: null }) }) }) }) }) }) }));

import { GOAL_TILE_NEEDS_A_PLAN, assertGoalShapes, assertNoRatingOnWidget, assertNoRatingAdded, holdsRating } from "./rating-widget-guard";

beforeEach(() => { access.value = false; });

describe("the Goal tile's plan gate", () => {
  it("refuses a newly added Rating on a free plan, in plain words", async () => {
    await expect(assertNoRatingOnWidget("w", [5], [], "goal")).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
  });
  it("allows it on a paid plan, and a Rating the tile already holds stays on a lapsed plan", async () => {
    access.value = true;
    await expect(assertNoRatingOnWidget("w", [5], [], "goal")).resolves.toBeUndefined();
    access.value = false;
    await expect(assertNoRatingOnWidget("w", [5], [5], "goal")).resolves.toBeUndefined();
    await expect(assertNoRatingAdded("w", { metric_ids: [5], template: "goal" }, { settings: { x: 1 } })).resolves.toBeUndefined();
  });
  it("treats a Goals overview that newly reads all Ratings as newly added, but lets one that stays all stay", async () => {
    await expect(assertNoRatingOnWidget("w", [], [], "goals-overview", true)).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
    await expect(assertNoRatingAdded("w", { metric_ids: [], template: "goals-overview", settings: {} }, { settings: { ratingSource: "all" } })).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
    await expect(assertNoRatingAdded("w", { metric_ids: [], template: "goals-overview", settings: { ratingSource: "all" } }, { settings: { ratingSource: "all" } })).resolves.toBeUndefined();
    const shape = (settings: unknown) => ({ store: { a: { type: "ziffr-widget", props: { template: "goals-overview", metricIds: [], settings } } } });
    await expect(assertGoalShapes("w", shape({ ratingSource: "all" }), shape({}))).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
    await expect(assertGoalShapes("w", shape({ ratingSource: "all" }), shape({ ratingSource: "all" }))).resolves.toBeUndefined();
    access.value = true;
    await expect(assertNoRatingOnWidget("w", [], [], "goals-overview", true)).resolves.toBeUndefined();
  });
  it("names only Goal tiles as widgets that hold a Rating", () => {
    expect(holdsRating("goal")).toBe(true);
    for (const t of ["number", "line", "table", "story", "note", null, undefined]) expect(holdsRating(t as never)).toBe(false);
  });
});
