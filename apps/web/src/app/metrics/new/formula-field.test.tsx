// @vitest-environment happy-dom
// The Formula field (#2928): the sign buttons put + - * / and brackets in at the cursor, and the line under the field says
// whether the formula can be read, with the reader's own words when it cannot.
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { FormulaChoice } from "@ziffr/core/derived-metrics";
import { FormulaField, formulaLine } from "./formula-field";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const choices = [{ slug: "revenue", name: "Revenue", period: "month", unit: "", aggregation: "sum" }] as unknown as FormulaChoice[];

describe("formulaLine", () => {
  it("says nothing for an empty formula", () => expect(formulaLine("  ", choices)).toBeNull());
  it("reads a good formula", () => expect(formulaLine("{revenue} * 2", choices)).toEqual({ ok: true, text: "The formula can be read." }));
  it("reads change( ) and prev( ) too", () => expect(formulaLine("change({revenue}) / 7", choices)?.ok).toBe(true));
  it("gives the reader's refusal", () => {
    const l = formulaLine("{revenue} +", choices);
    expect(l?.ok).toBe(false);
    expect(l?.text.length).toBeGreaterThan(0);
  });
  it("refuses a Metric that is not offered", () => expect(formulaLine("{other}", choices)).toMatchObject({ ok: false }));
});

function Host() {
  const [v, setV] = useState("");
  return <FormulaField choices={choices} value={v} onChange={setV} describedBy="x" />;
}

describe("FormulaField", () => {
  it("has the six sign buttons and shows the live line as the formula changes", async () => {
    const el = document.createElement("div");
    document.body.append(el);
    const root = createRoot(el);
    await act(async () => root.render(<Host />));
    const names = [...el.querySelectorAll('[aria-label="Signs and brackets"] button')].map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Plus", "Minus", "Times", "Divided by", "Open bracket", "Close bracket"]);
    expect(el.querySelector('[data-testid="formula-line"]')).toBeNull();
    const area = el.querySelector("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, "{revenue} +");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(el.querySelector('[data-testid="formula-line"]')?.className).toContain("text-destructive");
    root.unmount();
  });
});
