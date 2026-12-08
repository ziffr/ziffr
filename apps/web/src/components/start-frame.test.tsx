// The frame before a Workspace exists (spec 0093): its entries are there to be seen and lead nowhere.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StartFrame } from "./start-frame";

vi.mock("@/app/auth-actions", () => ({ signOut: async () => {} }));

const page = renderToStaticMarkup(
  <StartFrame person={{ id: "p1", email: "ada@acme.test" }} guide="https://docs.example/guide" collapsed={false}>x</StartFrame>,
);

describe("the frame before a Workspace exists", () => {
  it("says where the Workspace will stand", () => {
    expect(page).toContain("Your workspace");
  });

  it("shows the app's entries, none of them a way into a page", () => {
    for (const entry of ["Home", "Dashboards", "Metrics", "Schedule", "Decks", "Analyze"]) expect(page).toContain(entry);
    // Only the skip link and the user guide lead anywhere.
    expect([...page.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1]).sort()).toEqual(["#main", "https://docs.example/guide"]);
  });

  it("marks Home", () => {
    expect(page).toMatch(/aria-current="page"[^>]*>(?:(?!<\/button>).)*Home/);
  });
});
