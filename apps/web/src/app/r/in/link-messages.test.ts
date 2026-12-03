import { describe, expect, it } from "vitest";
import { linkMessage, type LinkFailure } from "./link-messages";

describe("linkMessage", () => {
  it("gives each failure its own title", () => {
    const failures: LinkFailure[] = ["other-browser", "used", "expired", "gone"];
    expect(new Set(failures.map((f) => linkMessage(f).title)).size).toBe(4);
  });
  it("tells the wrong browser what to do", () => {
    const m = linkMessage("other-browser");
    expect(m.title).toBe("This link does not work in this browser");
    expect(m.body).toContain("Open it in the browser where you asked for it");
  });
  it("keeps 'no longer works' for a mangled link", () => {
    expect(linkMessage("gone").title).toBe("This link no longer works");
  });
});
