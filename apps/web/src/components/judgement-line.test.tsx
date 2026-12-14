// The one line under analysis results (GLOSSARY: Takeaway, Widget): once for a page with an analysis, not at all without one.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Widget } from "@ziffr/core/types";
import { JUDGEMENT_LINE } from "@ziffr/core/takeaways/judgement-line";
import { WidgetsJudgementLine } from "./judgement-line";

const w = (template: Widget["template"], showForecast = false) => ({ template, settings: { showForecast } });

describe("WidgetsJudgementLine", () => {
  it("says the line once for several analysis results", () => {
    const html = renderToStaticMarkup(<WidgetsJudgementLine widgets={[w("forecast"), w("analysis"), w("line", true)]} />);
    expect(html.split(JUDGEMENT_LINE)).toHaveLength(2);
  });
  it("says nothing where no Widget shows a result", () => {
    expect(renderToStaticMarkup(<WidgetsJudgementLine widgets={[w("number"), w("line")]} />)).toBe("");
  });
});
