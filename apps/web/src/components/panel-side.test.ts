import { describe, expect, it } from "vitest";
import { panelSide } from "./panel-side";

describe("panelSide", () => {
  it("opens beside a small widget", () => expect(panelSide({ left: 100, right: 400 }, 1280, 320)).toBe("right"));
  it("opens on the left at the right edge", () => expect(panelSide({ left: 700, right: 1270 }, 1280, 320)).toBe("left"));
  it("stays inside the screen when the widget fills it", () => expect(panelSide({ left: 0, right: 2480 }, 2480, 320)).toBe("bottom"));
});
