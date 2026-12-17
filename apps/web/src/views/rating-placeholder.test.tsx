// A Rating already on a widget draws its name, latest Step and where it shows, never numbers on an axis (spec 0122, ticket #3236).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RatingPlaceholder, latestStepLabel } from "./rating-placeholder";

const scale = [{ label: "Low", value: 1 }, { label: "Good", value: 2 }, { label: "Not applicable", value: null }];
const m = { name: "Mood", slug: "mood", scale } as never;

describe("RatingPlaceholder", () => {
  it("names the Metric, its latest Step and where it shows", () => {
    const html = renderToStaticMarkup(<RatingPlaceholder metrics={[m]} series={{ mood: [{ period: "2027-01", value: 1 }, { period: "2027-02", value: 2 }] }} />);
    expect(html).toContain("Mood");
    expect(html).toContain("Good");
    expect(html).toContain("Rating - shown on its own page");
  });
  it("shows no Step without a value, and counts several Ratings", () => {
    expect(latestStepLabel(m, {})).toBeNull();
    expect(renderToStaticMarkup(<RatingPlaceholder metrics={[m, m]} series={{}} />)).toContain("2 Ratings");
  });
});
