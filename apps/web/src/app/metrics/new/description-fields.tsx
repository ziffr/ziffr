// The words a Metric carries about itself (GLOSSARY: Calculation Note, Other Name), the same three fields in the form for a Singular
// Metric, a Formula and a Total, so no kind has fewer than another: Description, How it is defined, Other names.
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CalculationNoteField } from "../calculation-note-field";
import { OtherNamesField } from "../other-names-field";

/** The three fields; `id` makes their ids unique on a page that holds several forms. They post as `description`, `calculation_note` and `other_names`. */
export function DescriptionFields({ id, className }: { id: string; className?: string }) {
  return (
    <div className={className ?? "grid gap-4"}>
      <div>
        <Label htmlFor={`${id}-description`} className="mb-1.5 block">Description</Label>
        <Textarea id={`${id}-description`} name="description" rows={2} placeholder="What is it, and why does it matter?" className="max-sm:text-base" />
      </div>
      <CalculationNoteField id={`${id}-calc`} />
      <OtherNamesField id={`${id}-other-names`} />
    </div>
  );
}
