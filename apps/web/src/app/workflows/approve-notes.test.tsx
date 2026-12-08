// The notes under the Approve step of the Workflow editor (GLOSSARY: Approval, Unusual Value): the rule spelled out
// and the warnings when nothing would wait.
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApproveNotes } from "./approve-notes";

type Props = Parameters<typeof ApproveNotes>[0];
const step: Props["step"] = { type: "approve", approvers: ["a"], values: "unusual" };
const check = { type: "check" as const, changePct: 30, outsideTarget: true };
const draw = (p: Partial<Props>) => renderToString(<ApproveNotes step={step} canEdit {...p} />).replaceAll("<!-- -->", "");

describe("ApproveNotes", () => {
  it("spells out what is unusual from the Check step", () => {
    const html = draw({ check });
    expect(html).toContain("Unusual: changes more than 30 % on the period before (any change from 0 counts), or is outside the target. Change this in the Check step.");
    expect(html).not.toContain('role="note"');
  });
  it("leaves out the target when that box is off, and the advice for a reader", () => {
    const html = draw({ check: { ...check, outsideTarget: false }, canEdit: false });
    expect(html).toContain("(any change from 0 counts).</p>");
    expect(html).not.toContain("target");
  });
  it("warns when no Approver is chosen", () => {
    expect(draw({ step: { ...step, approvers: [], values: "every" } })).toContain("No approver yet: every value is published without approval.");
  });
  it("warns without a Check step, with the button only where it can be added", () => {
    const warning = "There is no Check step, so no value is unusual and none waits for approval.";
    expect(draw({ onAddCheck: () => {} })).toContain("Add check");
    expect(draw({})).toContain(warning);
    expect(draw({})).not.toContain("Add check");
    expect(draw({ step: { ...step, values: "every" } })).not.toContain(warning);
  });
});
