"use client";
// The workspace's Number Style (spec 0022, ticket #108; GLOSSARY: Number Style): how it writes numbers. Until an
// Owner or Admin picks one it follows the Workspace Profile's country; the core checks the pick again on the server.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { setNumberStyle } from "@/app/settings-actions";
import { NUMBER_STYLES, numberStyleExample, type NumberStyle } from "@ziffr/core/number-style";


/** "Numbers look like", with a form for Owners and Admins; while nothing is chosen it says where the style comes from. */
export function NumberStyleForm({ style, chosen, country, canEdit }: { style: NumberStyle; chosen: boolean; country: string | null; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [s, setS] = useState<NumberStyle>(style);
  const source = chosen ? null : country ? `From the Workspace's country, ${country}, until an Owner or Admin picks a style.` : "The default, until an Owner or Admin picks a style or sets the Workspace's country.";
  const save = () => start(async () => {
    try { unwrap(await setNumberStyle(s)); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  const title = "Number style";
  const description = "How the workspace writes numbers: which mark groups the digits and which is the decimal. Values will be written in it, and a number such as 1.500 read by it.";
  if (!canEdit) return <SettingsSection title={title} description={description}><p className="text-sm">Numbers look like {numberStyleExample(style)}</p>{source && <p className="text-sm text-muted-foreground">{source}</p>}</SettingsSection>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      {/* Saving the shown style while it only follows the country fixes it, so the button is on then too. */}
      <SettingsSection title={title} description={description} footer={<Button type="submit" disabled={pending || (chosen && s === style)}>Save</Button>}>
        <Field>
          <FieldLabel htmlFor="number-style">Numbers look like</FieldLabel>
          <NativeSelect id="number-style" value={s} disabled={pending} onChange={(e) => setS(e.target.value as NumberStyle)} className="w-full">
            {NUMBER_STYLES.map((x) => <option key={x} value={x}>{numberStyleExample(x)}</option>)}
          </NativeSelect>
        </Field>
        {source && <p className="text-sm text-muted-foreground">{source}</p>}
      </SettingsSection>
    </form>
  );
}
