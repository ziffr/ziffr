"use client";
// The two buttons of a person's row (GLOSSARY: Organisation Admin; spec 0114). The core decides; this only asks and says what came back.
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { makeOrganisationAdmin, stepDownAsOrganisationAdmin } from "./actions";

/** Makes the person an Organisation Admin. */
export function MakeAdminButton({ personId, name }: { personId: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} aria-label={`Make ${name} an Organisation Admin`} onClick={() => start(async () => {
      try {
        unwrap(await makeOrganisationAdmin(personId));
        toast.success(`${name} is now an Organisation Admin`);
      } catch (err) {
        toast.error("That did not work", { description: shown(err) });
      }
    })}>Make Organisation Admin</Button>
  );
}

/** The signed-in Organisation Admin steps down. */
export function StepDownButton() {
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => start(async () => {
      try {
        unwrap(await stepDownAsOrganisationAdmin());
        toast.success("You stepped down as Organisation Admin");
      } catch (err) {
        toast.error("That did not work", { description: shown(err) });
      }
    })}>Step down</Button>
  );
}
