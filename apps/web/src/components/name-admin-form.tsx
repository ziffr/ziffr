"use client";
// Naming another Organisation Admin in place of the last one (GLOSSARY: Organisation Admin; spec 0086 decision 12). The people are
// read only after someone chooses to name one; the core decides who is offered and whether the appointment may happen.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { isActionError, shown, unwrap, type ActionError } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";

/** One person who can be named; `email` is there only where two names are the same. */
export type SuccessorPerson = { personId: string; name: string; email: string | null };

/** One Organisation: a button that reads the people, then a picker. `load` and `add` are the caller's own server actions. */
export function NameAdminForm({ organisation, load, add }: {
  organisation: { organisationId: string; name: string };
  load: () => Promise<{ people: SuccessorPerson[] } | ActionError>;
  add: (personId: string) => Promise<unknown>;
}) {
  const [pending, start] = useTransition();
  const [people, setPeople] = useState<SuccessorPerson[] | null>(null);
  const [person, setPerson] = useState("");
  const [added, setAdded] = useState(false);
  const id = `admin-successor-${organisation.organisationId}`;
  const read = () => start(async () => {
    try { setPeople(unwrap(await load()).people); } catch (err) { toast.error("Not read", { description: shown(err) }); }
  });
  const save = () => start(async () => {
    try {
      const r = await add(person);
      if (isActionError(r)) unwrap(r);
      setAdded(true);
      toast.success("Organisation Admin added", { description: `${organisation.name} now has another Admin.` });
    } catch (err) { toast.error("Not added", { description: shown(err) }); }
  });
  if (added) return <p role="status" className="break-words text-sm">{organisation.name} now has another Organisation Admin.</p>;
  if (people === null) {
    return <div><Button type="button" variant="outline" className="h-auto min-h-11 max-w-full whitespace-normal py-2 text-left" disabled={pending} onClick={read}>Name another Organisation Admin of {organisation.name}</Button></div>;
  }
  if (!people.length) {
    return <p className="break-words text-sm">Nobody else can be an Organisation Admin of {organisation.name} yet. Invite someone to one of its Workspaces; once they have signed in, come back.</p>;
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex min-w-0 flex-col gap-3">
      <Field>
        <FieldLabel htmlFor={id}>New Organisation Admin of {organisation.name}</FieldLabel>
        <NativeSelect id={id} value={person} onChange={(e) => setPerson(e.target.value)} className="w-full min-w-0 max-w-sm text-base">
          <option value="">Choose a person</option>
          {people.map((p) => <option key={p.personId} value={p.personId}>{p.email ? `${p.name} (${p.email})` : p.name}</option>)}
        </NativeSelect>
        <FieldDescription>They can see who works in the Organisation and manage it. It gives them no access to what is in a Workspace.</FieldDescription>
      </Field>
      <div><Button type="submit" className="min-h-11" disabled={pending || !person}>Make them an Admin</Button></div>
    </form>
  );
}
