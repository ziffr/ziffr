"use client";
// The name of the Workspace's Organisation, for the people who administer it (GLOSSARY: Organisation, Organisation Admin; spec
// 0086, ticket #2117). The page shows it to Organisation Admins only; the core checks again and the id is never trusted.
import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { renameOrganisation } from "@/app/settings-actions";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { shown, unwrap } from "@/lib/action-error";
import type { OrganisationRename } from "@ziffr/core/organisations";
import { dayWords } from "@ziffr/core/retention-words";

/** The Organisation's name with a Save, in plain words, and which Admin renamed it last. */
export function OrganisationNameForm({ id, name, lastRename, peopleLink = false }: { id: string; name: string; lastRename: OrganisationRename | null; /** Shown only where the Organisation Admin screens are on. */ peopleLink?: boolean }) {
  const [pending, start] = useTransition();
  const [n, setN] = useState(name);
  const save = () => start(async () => {
    try {
      unwrap(await renameOrganisation(id, n));
      toast.success("Saved");
    } catch (err) {
      toast.error("The name was not saved", { description: shown(err) });
    }
  });
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      save();
    }}>
      <SettingsSection title="Organisation" description="Your Workspaces belong to this Organisation. Its name shows above them in the Workspace menu when you have more than one." footer={<Button type="submit" className="h-11 md:h-9" disabled={pending || !n.trim() || n.trim() === name}>Save</Button>}>
        <Field>
          <FieldLabel htmlFor="organisation-name">Organisation name</FieldLabel>
          <Input id="organisation-name" value={n} onChange={(e) => setN(e.target.value)} maxLength={80} className="h-11 text-base md:h-9 md:text-sm" />
        </Field>
        {peopleLink && <Link href="/organisation/people" className="inline-flex min-h-11 items-center text-sm font-medium underline">See the people in your Organisation</Link>}
        {peopleLink && <Link href="/organisation/requests" className="inline-flex min-h-11 items-center text-sm font-medium underline">Ask to add people</Link>}
        {peopleLink && <Link href="/organisation/ask-ziffr" className="inline-flex min-h-11 items-center text-sm font-medium underline">Ask Ziffr key</Link>}
        {peopleLink && <Link href="/organisation/billing" className="inline-flex min-h-11 items-center text-sm font-medium underline">Billing Owner</Link>}
        {peopleLink && <Link href="/organisation/log" className="inline-flex min-h-11 items-center text-sm font-medium underline">Organisation Log</Link>}
        {lastRename && <p className="text-sm text-muted-foreground">Last renamed by {lastRename.by} on {dayWords(lastRename.at.slice(0, 10))}.</p>}
      </SettingsSection>
    </form>
  );
}
