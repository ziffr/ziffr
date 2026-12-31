"use client";

// The field for a Metric's Other Names (spec 0077; GLOSSARY: Other Name), the same in the new-Metric forms and in Edit
// details. It is short until asked for: a button, or the field at once where the Metric has names. It posts as
// `other_names`, one name per line, and only while it is shown, so a form without it changes nothing. The core checks
// every name again.
import { useState } from "react";
import { Plus } from "lucide-react";
import { cleanOtherNames, OTHER_NAMES_HINT, OTHER_NAMES_LABEL, otherNamesFromLines } from "@ziffr/core/other-names";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** A button that opens a labelled text area for one Other Name per line; the browser holds the form back, in words, while
 * a name is not allowed. */
export function OtherNamesField({ id, defaultValue = [], className, shown = false }: { id: string; defaultValue?: readonly string[]; className?: string; /** The field at once, without the button. */ shown?: boolean }) {
  const [open, setOpen] = useState(shown || defaultValue.length > 0);
  const [asked, setAsked] = useState(false);
  const [problem, setProblem] = useState("");
  if (!open) {
    return (
      <div className={className}>
        <Button type="button" variant="ghost" size="sm" onClick={() => { setOpen(true); setAsked(true); }}><Plus aria-hidden /> Add other names</Button>
      </div>
    );
  }
  return (
    <div className={className}>
      <Label htmlFor={id} className="mb-1.5 block">{OTHER_NAMES_LABEL}</Label>
      <Textarea
        id={id} name="other_names" defaultValue={defaultValue.join("\n")} rows={3} autoFocus={asked}
        aria-describedby={`${id}-hint`} aria-invalid={problem ? true : undefined}
        onChange={(e) => {
          const checked = cleanOtherNames(otherNamesFromLines(e.target.value));
          const words = "error" in checked ? checked.error : "";
          e.target.setCustomValidity(words);
          setProblem(words);
        }}
      />
      <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">{OTHER_NAMES_HINT}</p>
      {problem && <p role="alert" className="mt-1 text-xs text-destructive">{problem}</p>}
    </div>
  );
}
