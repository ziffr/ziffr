// A Rating's Target card (GLOSSARY: Rating, Step, Target Range; Targets for Ratings): the picker lists the Scale's Steps by name with "No target" first.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/app/series-actions", () => ({ updateMetricDetails: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { RatingTargetCard } from "./rating-target-picker";

const scale = [{ label: "Off track", value: 1 }, { label: "On track", value: 2 }, { label: "Not applicable", value: null }];
const card = (o: object) => renderToStaticMarkup(<RatingTargetCard metricId={1} scale={scale} polarity="higher" targetMin={null} targetMax={null} canEdit ownerName="Ada" {...o} />);

describe("RatingTargetCard", () => {
  it("offers No target and each numbered Step, never Not applicable", () => {
    const html = card({});
    expect(html).toContain("No target");
    expect(html).toContain("Off track or better");
    expect(html).toContain("On track or better");
    expect(html).not.toContain("Not applicable or");
  });
  it("words the Steps as or lower when lower is better, and selects the current target", () => {
    const html = card({ polarity: "lower", targetMax: 2 });
    expect(html).toContain("On track or lower");
    expect(html).toContain("Target: On track or lower");
  });
  it("shows no picker to someone who may not edit, and explains a range Polarity", () => {
    expect(card({ canEdit: false })).not.toContain("<select");
    const range = card({ polarity: "target" });
    expect(range).not.toContain("<select");
    expect(range).toContain("only where higher or lower is better");
  });
});
