// @vitest-environment happy-dom
// The Offered group of a Slot picker (spec 0100 ticket 3; GLOSSARY: Offered Metric, Slot): a group "From <source>" with an "Offered" label,
// nothing at all when the list is absent (a Guest, a Viewer), a plain reason for a View that takes none, and the limits in words.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OFFERED_PICK_WORDS } from "@ziffr/core/offered-limits";
import type { OfferedPick } from "@ziffr/core/offered-picker";

vi.mock("@/app/canvas-actions", () => ({ offeredPick: async () => null }));
import { SlotFills } from "./slot-fills";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const own = [{ id: 1, name: "Own revenue", unit: "EUR", period: "month" }];
const pick = (over: Partial<OfferedPick> = {}): OfferedPick => ({ groups: [{ source: "Source dept", metrics: [{ id: 50, name: "Zebra pipeline", unit: "EUR", period: "month" }, { id: 51, name: "Zebra tons", unit: "t", period: "week" }] }], used: 0, limit: 60, ...over });
const multi = [{ label: "Lines", multiple: true }];
const single = [{ label: "The number", multiple: false }];

let root: Root | null = null;
let box: HTMLElement;
function show(el: React.ReactElement) {
  box = document.createElement("div");
  document.body.append(box);
  root = createRoot(box);
  act(() => root!.render(el));
}
afterEach(() => { act(() => root?.unmount()); box?.remove(); root = null; });
const noop = () => {};

describe("SlotFills with Offered Metrics", () => {
  it("lists them under the source with an Offered label", () => {
    show(<SlotFills slots={multi} metrics={own} fills={[[]]} onChange={noop} offered={{ pick: pick(), view: "table" }} />);
    expect(box.textContent).toContain("From Source dept");
    expect(box.textContent).toContain("Zebra pipeline");
    expect(box.textContent).toContain("Offered");
  });

  it("draws no group, heading or hint when nothing is offered", () => {
    show(<SlotFills slots={multi} metrics={own} fills={[[]]} onChange={noop} />);
    expect(box.textContent).not.toContain("From ");
    expect(box.textContent).not.toContain("Offered");
  });

  it("says in plain words that a forecast takes none, and lists none", () => {
    show(<SlotFills slots={single} metrics={own} fills={[[]]} onChange={noop} offered={{ pick: pick(), view: "forecast" }} />);
    expect(box.textContent).not.toContain("Zebra pipeline");
    expect(box.querySelector("[role=status]")?.textContent ?? "").toMatch(/offer|assumption/i);
  });

  it("greys out a Metric that does not fit the scale of the one picked, with the reason", () => {
    show(<SlotFills slots={multi} metrics={own} fills={[[1]]} onChange={noop} offered={{ pick: pick(), view: "line" }} />);
    const boxes = [...box.querySelectorAll<HTMLElement>("[role=checkbox]")];
    expect(boxes.some((b) => b.getAttribute("aria-disabled") === "true" || b.hasAttribute("data-disabled"))).toBe(true);
    expect(box.textContent).toContain("Does not fit");
  });

  it("shows the limit in words once the Dashboard holds its most", () => {
    show(<SlotFills slots={multi} metrics={own} fills={[[]]} onChange={noop} offered={{ pick: pick({ used: 60 }), view: "table" }} />);
    expect(box.textContent).toContain(OFFERED_PICK_WORDS.dashboardFull);
  });
});
