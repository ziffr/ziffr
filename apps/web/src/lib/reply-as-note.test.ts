import { describe, expect, it } from "vitest";
import { replyMayBecomeNote } from "./reply-as-note";

describe("Add as note on a Thread reply", () => {
  it("is offered on an ordinary reply", () => {
    expect(replyMayBecomeNote({ body: "Two fairs this month.", correction_value: null })).toBe(true);
  });
  it("is not offered on the words of a send-back", () => {
    expect(replyMayBecomeNote({ body: "Sent back: check the March figure", correction_value: null })).toBe(false);
    expect(replyMayBecomeNote({ body: "Rejected: outside the range", correction_value: null })).toBe(false);
  });
  it("is not offered on a proposed Correction, whatever its number", () => {
    expect(replyMayBecomeNote({ body: "It was 47, one order was missing.", correction_value: 47 })).toBe(false);
    expect(replyMayBecomeNote({ body: "Zero in fact.", correction_value: 0 })).toBe(false);
  });
  it("is not offered on a status line", () => {
    expect(replyMayBecomeNote({ body: "Closed.", correction_value: null, status_line: true })).toBe(false);
  });
  it("is not offered on an empty reply", () => {
    expect(replyMayBecomeNote({ body: "  ", correction_value: null })).toBe(false);
  });
});
