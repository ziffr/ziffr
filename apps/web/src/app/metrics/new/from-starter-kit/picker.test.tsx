// @vitest-environment happy-dom
// Ticking Metrics of a Pack (ticket 1568; GLOSSARY: Pack): what a ticked Metric needs is ticked and sent with it, what
// is made once for each line of a Repeat cannot be ticked, more than one go makes is not sent, and what was already made
// is linked and asked about before it is made a second time (ticket 1579).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PackPicker } from "./picker";

const pick = vi.hoisted(() => vi.fn(async () => ({ metrics: [{ slug: "orders", name: "Orders" }], targetsToSet: [], tagsLeftOut: [] })));
vi.mock("@/app/pack-setup-actions", () => ({ pickMetrics: pick }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const entry = (key: string, needs: string[] = [], onePer: string | null = null) => ({ key, name: key, period: "month", unit: "", needs, onePer, made: [] as { slug: string; name: string }[] });
const pack = { installId: 7, name: "Shop", entries: [entry("orders"), entry("revenue"), entry("aov", ["orders", "revenue"]), entry("commit", [], "salesperson")] };

let host: HTMLElement; let root: Root;
async function show(max = 20, shown = pack) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<PackPicker pack={shown} max={max} />); });
  return { boxes: [...host.querySelectorAll("input")], button: host.querySelector("button")! };
}
const press = (e: HTMLElement) => act(async () => { e.click(); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); pick.mockClear(); });

describe("picking Metrics of a Pack", () => {
  it("ticks what a calculated Metric needs and sends it along, then links what was made", async () => {
    const { boxes, button } = await show();
    expect(button.disabled).toBe(true);
    await press(boxes[2]!);
    expect(boxes.map((b) => [b.checked, b.disabled])).toEqual([[true, true], [true, true], [true, false], [false, true]]);
    expect(button.textContent).toBe("Make 3 Metrics");
    await press(button);
    expect(pick).toHaveBeenCalledWith(7, ["aov", "orders", "revenue"], []);
    expect(host.querySelector("a")?.getAttribute("href")).toBe("/metrics/orders");
    expect(button.disabled).toBe(true);
  });

  it("links what was already made and asks before making it again, a needed one too", async () => {
    const had = { ...pack, entries: pack.entries.map((e) => (e.key === "orders" ? { ...e, made: [{ slug: "orders-old", name: "Old orders" }] } : e)) };
    const { boxes, button } = await show(20, had);
    expect(host.querySelector("a")?.getAttribute("href")).toBe("/metrics/orders-old");
    await press(boxes[2]!);
    await press(button);
    expect(pick).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Already made: orders.");
    const named = (words: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === words)!;
    await press(named("Cancel"));
    expect(pick).not.toHaveBeenCalled();
    await press(named("Make 3 Metrics"));
    await press(named("Make 3 Metrics anyway"));
    expect(pick).toHaveBeenCalledWith(7, ["aov", "orders", "revenue"], ["orders"]);
  });

  it("sends nothing when more are ticked than one go makes", async () => {
    const { boxes, button } = await show(2);
    await press(boxes[2]!);
    expect(button.disabled).toBe(true);
    expect(host.textContent).toContain("Pick fewer");
  });
});
