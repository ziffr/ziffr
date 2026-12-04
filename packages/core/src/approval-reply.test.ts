// Reading a reply to the Approvals message (GLOSSARY: Approval; spec 0080 ticket 16).
import { describe, expect, it } from "vitest";
import { readApprovalsReply } from "./approval-reply";

describe("readApprovalsReply", () => {
  it("reads 'approve all' on its own", () => {
    expect(readApprovalsReply("Approve all", 3)).toEqual({ kind: "all" });
    expect(readApprovalsReply("approve all.\n\nSent from my iPhone", 3)).toEqual({ kind: "all" });
  });
  it("reads one decision per numbered line, with a note for a send back", () => {
    expect(readApprovalsReply("1 approve\n2: send back: please check the refund\n3. Approved", 3)).toEqual({
      kind: "lines",
      decisions: [{ position: 1, decision: "approve" }, { position: 2, decision: "send_back", note: "please check the refund" }, { position: 3, decision: "approve" }],
    });
  });
  it("ignores the quoted message under the reply", () => {
    expect(readApprovalsReply("1 approve\n\nOn Mon, Ziffr wrote:\n> 2 send back: no", 2)).toEqual({ kind: "lines", decisions: [{ position: 1, decision: "approve" }] });
  });
  it("accepts a lone 'approve' only when one line was listed", () => {
    expect(readApprovalsReply("approve", 1)).toEqual({ kind: "lines", decisions: [{ position: 1, decision: "approve" }] });
    expect(readApprovalsReply("approve", 2)).toMatchObject({ kind: "unclear" });
  });
  it("calls anything else unclear, so that nothing is decided", () => {
    for (const r of ["yes", "ok", "1 approve but check it", "9 approve", "0 approve", "1 approve\n1 approve", "2 send back", "", "approve all\n1 approve", "approve 1", null, 5]) {
      expect(readApprovalsReply(r, 2)).toMatchObject({ kind: "unclear" });
    }
    expect(readApprovalsReply(`1 send back: ${"x".repeat(1001)}`, 1)).toMatchObject({ kind: "unclear", why: "long" });
  });
});
