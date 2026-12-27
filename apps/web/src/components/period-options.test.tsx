// Every Period the core supports is in the options the forms offer, and the forms draw them from PeriodOptions.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CURRENT_PERIOD, PERIODS, PERIOD_LABEL } from "@ziffr/core/periods";
import { PeriodOptions } from "./period-options";

const FORMS = ["src/app/metrics/[slug]/edit-details.tsx", "src/app/metrics/new/period.tsx", "src/app/metrics/new/derived-form.tsx"];

describe("PeriodOptions", () => {
  it("offers each Period the core has a name for, with its plain label", () => {
    const html = renderToStaticMarkup(<PeriodOptions />);
    // CURRENT_PERIOD is a second table keyed by every Period: a Period added to the type shows up in both.
    for (const p of new Set([...Object.keys(CURRENT_PERIOD), ...Object.keys(PERIOD_LABEL), ...PERIODS])) {
      expect(html).toContain(`<option value="${p}">${PERIOD_LABEL[p as keyof typeof PERIOD_LABEL]}</option>`);
    }
    expect(PERIODS).toEqual(["day", "week", "month", "quarter", "year"]);
    expect(html).toContain("Quarterly");
  });
  it("leaves out only what a form asks it to", () => {
    expect(renderToStaticMarkup(<PeriodOptions only={(p) => p !== "day"} />)).not.toContain("Daily");
  });
  it.each(FORMS)("%s builds its Period choice from PeriodOptions", (f) => {
    const src = readFileSync(f, "utf8");
    expect(src).toContain("<PeriodOptions");
    expect(src).not.toContain("Object.keys(PERIOD_LABEL)");
  });
});
