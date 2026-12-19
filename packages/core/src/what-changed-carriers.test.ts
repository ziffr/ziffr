// What changed that reads "all I may see" (spec 0126) is never carried: not as a slide shape of a deck View Link, not inside a free layout in a widget of a Snapshot or View Link.
import { describe, expect, it } from "vitest";
import { settingsWithoutNamers, withoutAllRatingShapes } from "./rating-widget-guard";

const shape = (template: string, settings: unknown) => ({ type: "ziffr-widget", props: { template, settings: JSON.stringify(settings) } });
const doc = (store: Record<string, unknown>) => ({ store });

describe("What changed with all I may see in a carrier", () => {
  it("is stripped from a deck's slide document, one picked by id stays", () => {
    const out = withoutAllRatingShapes(doc({ a: shape("what-changed", { metricSource: "all" }), b: shape("what-changed", { changeWindow: "week" }), c: shape("number", { metricSource: "all" }) }));
    expect(Object.keys(out.store).sort()).toEqual(["b", "c"]);
  });
  it("is stripped from a free layout inside a widget's settings", () => {
    const settings = { canvas: { document: doc({ a: shape("what-changed", { metricSource: "all" }), b: shape("number", {}) }) } };
    const out = settingsWithoutNamers(settings) as typeof settings;
    expect(Object.keys(out.canvas.document.store)).toEqual(["b"]);
  });
  it("is stripped from a free layout nested one level deeper", () => {
    const inner = shape("canvas", { canvas: { document: doc({ a: shape("what-changed", { metricSource: "all" }) }) } });
    const out = settingsWithoutNamers({ canvas: { document: doc({ x: inner }) } }) as { canvas: { document: { store: Record<string, { props: { settings: string } }> } } };
    expect(Object.keys(JSON.parse(out.canvas.document.store.x.props.settings).canvas.document.store)).toEqual([]);
  });
});
