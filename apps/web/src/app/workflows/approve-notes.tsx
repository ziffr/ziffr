// What the Approve step of the Workflow editor says about itself (GLOSSARY: Approval, Approver, Unusual Value): the rule
// that makes a value unusual, and warnings when no value would wait. Words only; the core decides (workflow-engine.ts).
import { Button } from "@/components/ui/button";
import type { WorkflowStep } from "@ziffr/core/types";

/** The notes under an Approve step, from the editor's current, unsaved steps. Shown to readers too; `onAddCheck` is left
 * out for them and when the Workflow has no room for another step. */
export function ApproveNotes({ step, check, canEdit, onAddCheck }: {
  step: Extract<WorkflowStep, { type: "approve" }>;
  check?: Extract<WorkflowStep, { type: "check" }>;
  canEdit: boolean;
  onAddCheck?: () => void;
}) {
  const unusual = step.values !== "every";
  return (
    <div className="mt-2 grid gap-1 text-xs text-muted-foreground">
      {/* The same rule as unusualReasons (workflow-rules.ts), which takes a share below 0 % as 0 %. */}
      {unusual && check && (
        <p>Unusual: changes more than {Math.max(0, check.changePct)} % on the period before (any change from 0 counts){check.outsideTarget ? ", or is outside the target" : ""}.{canEdit && " Change this in the Check step."}</p>
      )}
      {step.approvers.length === 0 && <p role="note" className="text-[var(--foreground)]">No approver yet: every value is published without approval.</p>}
      {unusual && !check && (
        <div className="flex flex-wrap items-center gap-x-2">
          <p role="note" className="text-[var(--foreground)]">There is no Check step, so no value is unusual and none waits for approval.</p>
          {onAddCheck && <Button type="button" variant="link" size="text" onClick={onAddCheck} className="text-foreground max-sm:min-h-11">Add check</Button>}
        </div>
      )}
    </div>
  );
}
