/** Tests for callOutcome: the words a Feed's last call is summed up in (glossary: Feed, Raw Record). */
import { describe, expect, it } from "vitest";
import { callOutcome } from "./feeds";

const r = (status: string) => ({ status }) as never;

describe("callOutcome", () => {
  it("is null when nothing was sent", () => {
    expect(callOutcome([])).toBeNull();
  });
  it("is unchanged when every set was the same as before", () => {
    expect(callOutcome([r("unchanged"), r("unchanged")])).toBe("unchanged");
  });
  it("is changed when anything was recorded, even beside refused ones", () => {
    expect(callOutcome([r("unchanged"), r("recorded"), r("refused")])).toBe("changed");
    expect(callOutcome([r("awaiting_approval")])).toBe("changed");
    expect(callOutcome([r("locked")])).toBe("changed");
  });
  it("is refused when nothing changed and something was refused", () => {
    expect(callOutcome([r("unchanged"), r("refused")])).toBe("refused");
  });
});
