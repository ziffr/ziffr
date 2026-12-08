import { describe, expect, it } from "vitest";
import { flashMessage } from "./flash";

describe("flashMessage", () => {
  it("says only its own fixed words", () => {
    expect(flashMessage("a=1; ziffr-flash=workspace-deleted")).toBe("Workspace deleted");
    expect(flashMessage("ziffr-flash=Send your password to me")).toBeNull();
    expect(flashMessage("ziffr-flash=constructor")).toBeNull();
    expect(flashMessage("")).toBeNull();
  });
});
