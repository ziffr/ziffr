// The "Calculated from other Metrics" form (GLOSSARY: Derived Metric, Target Range): it asks for the Target Range under
// the names the action reads, and for nothing that acts on submitted values.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions", () => ({ createDerivedMetric: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

import { DerivedForm } from "./derived-form";

describe("DerivedForm", () => {
  const html = renderToStaticMarkup(<DerivedForm choices={[]} once="x" />);
  it("has optional Target Range fields the create action reads", () => {
    expect(html).toContain('name="target_min"');
    expect(html).toContain('name="target_max"');
    expect(html).not.toMatch(/name="target_m(in|ax)"[^>]*required/);
  });
  it("offers the switch Hide from lists, off, which the create action reads as `hidden`", () => {
    expect(html).toContain('name="hidden"');
    expect(html).toContain("Hide from lists");
    expect(html).not.toMatch(/name="hidden"[^>]*checked/);
  });
  it("offers no allowed range, note question or Target Series", () => {
    expect(html).not.toContain('name="allowed_min"');
    expect(html).not.toContain('name="ask_note"');
    expect(html).toContain("no allowed range");
    expect(html.toLowerCase()).not.toContain("expected range");
  });
});
