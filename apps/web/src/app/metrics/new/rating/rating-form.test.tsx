// The Rating form's Format list (spec 0122; GLOSSARY: Rating, Scale): Rating is chosen there, the plan message points to the plans.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("./actions", () => ({ createRatingAction: vi.fn() }));

import { RatingForm } from "./rating-form";

describe("RatingForm", () => {
  it("shows the Format list with Rating chosen, and the name carried over", () => {
    const html = renderToStaticMarkup(<RatingForm available defaultName="Customer mood" />);
    expect(html).toContain("Rating");
    expect(html).toMatch(/<option value="rating" selected/);
    expect(html).toContain('value="Customer mood"');
    expect(html).toContain("The Scale can’t be changed later.");
  });
  it("says Ratings are part of a paid plan, with the way to the plans, and turns Create off", () => {
    const html = renderToStaticMarkup(<RatingForm available={false} />);
    expect(html).toContain("Ratings are part of a paid plan");
    expect(html).toContain('href="/settings/plan"');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Create rating/);
  });
  it("offers Who submits with only the creator ticked", () => {
    const people = [{ id: "me", name: "Anna Weber", role: "Owner", color: "#111" }, { id: "ben", name: "Ben Roth", role: "Sales", color: "#222" }];
    const html = renderToStaticMarkup(<RatingForm available people={people} viewer="me" />);
    expect(html).toContain("Who submits");
    expect(html).toMatch(/<input[^>]*name="submitters"[^>]*checked=""[^>]*value="me"/);
    expect(html).not.toMatch(/<input[^>]*checked=""[^>]*value="ben"/);
  });
});
