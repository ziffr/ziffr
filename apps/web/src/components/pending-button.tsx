"use client";
// The submit button of a form that makes something (GLOSSARY: none; a shared look). While its form is working it is
// disabled and turns a spinner, so one press cannot send the form twice (a second press would be queued and run too).
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** A submit Button that waits for its form. `pending` is for forms that call their action from `onSubmit`, where
 * the form itself reports nothing. */
export function PendingButton({ pending, disabled, children, ...props }: React.ComponentProps<typeof Button> & { pending?: boolean }) {
  const status = useFormStatus();
  const busy = pending ?? status.pending;
  return (
    <Button {...props} type="submit" disabled={disabled || busy} aria-busy={busy}>
      {busy && <Spinner />}
      {children}
    </Button>
  );
}
