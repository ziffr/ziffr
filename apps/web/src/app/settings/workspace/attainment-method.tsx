"use client";
// The workspace's Attainment method (spec 0022, ticket #130; GLOSSARY: Attainment): how the percentage of target is
// computed for Metrics without a method of their own. Owners and Admins change it; the core checks the pick again.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { setAttainmentMethod } from "@/app/settings-actions";
import { ATTAINMENT_METHODS, ATTAINMENT_METHOD_LABEL, ATTAINMENT_METHOD_RULE, type AttainmentMethod } from "@ziffr/core/attainment-method";


/** "Attainment", with a form for Owners and Admins and the method in words for everyone else. */
export function AttainmentMethodForm({ method, canEdit }: { method: AttainmentMethod; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [m, setM] = useState<AttainmentMethod>(method);
  const save = () => start(async () => {
    try { unwrap(await setAttainmentMethod(m)); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  const title = "Attainment";
  const description = "How the percentage of target is computed, for every Metric without a method of its own. The two agree for “higher is better” with a target above zero; for 5 against at most 10, by ratio is 200 %, by distance 150 %. Snapshots and frozen View Links keep the method they were made with.";
  if (!canEdit) return <SettingsSection title={title} description={description}><p className="text-sm">Attainment is computed {ATTAINMENT_METHOD_LABEL[method].toLowerCase()}: {ATTAINMENT_METHOD_RULE[method]}.</p></SettingsSection>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <SettingsSection title={title} description={description} footer={<Button type="submit" disabled={pending || m === method}>Save</Button>}>
        <Field>
          <FieldLabel htmlFor="attainment-method">Attainment is computed</FieldLabel>
          <NativeSelect id="attainment-method" value={m} disabled={pending} onChange={(e) => setM(e.target.value as AttainmentMethod)} className="w-full">
            {ATTAINMENT_METHODS.map((x) => <option key={x} value={x}>{ATTAINMENT_METHOD_LABEL[x].toLowerCase()}: {ATTAINMENT_METHOD_RULE[x]}</option>)}
          </NativeSelect>
        </Field>
      </SettingsSection>
    </form>
  );
}
