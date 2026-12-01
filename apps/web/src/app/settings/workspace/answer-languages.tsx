"use client";
// The workspace's Answer Languages (spec 0022, ticket #118; GLOSSARY: Answer Language): the languages whose words
// ("last week", "letzte Woche") Ziffr understands in an answer. Until an Owner or Admin picks them they follow the
// Workspace Profile's country; the core checks the pick again on the server.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { setAnswerLanguages } from "@/app/settings-actions";

/** "Answers are read in", with checkboxes for Owners and Admins; while nothing is chosen it says where they come from. */
export function AnswerLanguagesForm({ languages, options, chosen, country, canEdit }: { languages: string[]; options: { code: string; name: string }[]; chosen: boolean; country: string | null; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<string[]>(languages);
  const nameOf = (c: string) => options.find((o) => o.code === c)?.name ?? c;
  const source = chosen ? null : country ? `English and the languages of the Workspace's country, ${country}, until an Owner or Admin picks them.` : "English, until an Owner or Admin picks languages or sets the Workspace's country.";
  const same = chosen && picked.length === languages.length && picked.every((c) => languages.includes(c));
  const save = () => start(async () => {
    try { unwrap(await setAnswerLanguages(picked)); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  const title = "Answer languages";
  const description = "The languages Ziffr understands in an answer, so that “last week” or “letzte Woche” names the period, not the value. Only these are tried, so words of different languages never mix.";
  if (!canEdit) return <SettingsSection title={title} description={description}><p className="text-sm">Answers are read in {languages.map(nameOf).join(", ")}</p>{source && <p className="text-sm text-muted-foreground">{source}</p>}</SettingsSection>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      {/* Saving the shown languages while they only follow the country fixes them, so the button is on then too. */}
      <SettingsSection title={title} description={description} footer={<Button type="submit" disabled={pending || picked.length === 0 || same}>Save</Button>}>
        <FieldSet disabled={pending} className="gap-1">
          <FieldLegend variant="label">Answers are read in</FieldLegend>
          <div className="flex flex-wrap gap-x-5">
            {options.map((o) => (
              <label key={o.code} className="flex min-h-11 items-center gap-2 text-sm">
                <Checkbox checked={picked.includes(o.code)} onCheckedChange={(v) => setPicked((p) => (v ? [...p, o.code] : p.filter((c) => c !== o.code)))} />
                {o.name}
              </label>
            ))}
          </div>
        </FieldSet>
        {picked.length === 0 && <p className="text-sm text-muted-foreground">Pick at least one language.</p>}
        {source && <p className="text-sm text-muted-foreground">{source}</p>}
      </SettingsSection>
    </form>
  );
}
