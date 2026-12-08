// The trial's line beside the upgrade box (GLOSSARY: Trial Workspace): a wide screen keeps only a reached limit, a phone the line.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TrialBar } from "./trial-bar";

vi.mock("./end-trial-button", () => ({ EndTrialButton: () => null }));
vi.mock("./workspace-export-button", () => ({ WorkspaceExportButton: () => null }));

const html = (boxed: boolean, reached: string[] = []) =>
  renderToStaticMarkup(<TrialBar daysLeft={9} endsAt="2027-01-10T00:00:00Z" boxed={boxed} usage={{ line: "1 of 5 people", reached }} />);

describe("TrialBar", () => {
  it("is on every screen without the box", () => {
    expect(html(false)).not.toMatch(/<p class="[^"]*md:hidden"/);
    expect(html(false)).toContain("Download your values");
  });

  it("is only for a phone beside the box", () => {
    expect(html(true)).toMatch(/<p class="[^"]*md:hidden">/);
    expect(html(true)).not.toContain("md:block");
  });

  it("still tells the person with the box that a limit is reached", () => {
    expect(html(true, ["No more people fit."])).toMatch(/md:block">No more people fit\.<\/p>/);
  });
});
