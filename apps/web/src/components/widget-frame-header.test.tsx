// What a Widget's header holds (GLOSSARY: Widget, Quick look): its title, the chat mark only where there is something to
// read, and the three-dot menu. No other button stays in the title bar.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { sampleCanvasData } from "@ziffr/core/sample-data";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/viewer", () => ({}));
vi.mock("@/lib/demo-visit-action", () => ({}));
vi.mock("@/app/canvas-actions", () => ({}));
vi.mock("@/app/picker-metric-actions", () => ({ mayMakeMetric: async () => false, makePickerMetric: async () => null, makeWidgetMetric: async () => null }));
vi.mock("@/app/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
import { WidgetFrame } from "./widget-frame";

const data = sampleCanvasData("sara", "1,234.5");
const id = data.metrics[0].id;
const widget = { id: 1, template: "number", metric_ids: [id], settings: {}, title: null } as unknown as Parameters<typeof WidgetFrame>[0]["widget"];
const buttons = (over: Partial<typeof data>) => {
  const html = renderToStaticMarkup(<WidgetFrame widget={widget} data={{ ...data, ...over }} targets={[]} />);
  return [...html.matchAll(/<button[^>]*?aria-label="([^"]*)"/g)].map((m) => m[1]);
};

describe("WidgetFrame header", () => {
  it("holds only the menu where there is nothing to read", () => {
    expect(buttons({ openActions: {}, openNotes: {} })).toEqual([`Options for ${data.metrics[0].name}`]);
  });

  it("adds the chat mark for notes alone", () => {
    expect(buttons({ openActions: {}, openNotes: { [id]: 2 } })).toEqual([`2 notes for ${data.metrics[0].name}`, `Options for ${data.metrics[0].name}`]);
  });
});
