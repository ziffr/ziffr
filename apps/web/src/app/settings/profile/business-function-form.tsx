"use client";
// "Your job here" on Your settings: the person says what part of the business they work in (GLOSSARY: Business
// Function). Only they and the Workspace's Owners and Admins can see it; the core checks the value against the list.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { SheetClose } from "@/components/ui/sheet";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { setMyBusinessFunction } from "@/app/settings-actions";
import { BUSINESS_FUNCTIONS, BUSINESS_FUNCTION_LABELS, type BusinessFunction } from "@ziffr/pack/business-functions";

/** The question about your own work in this Workspace, with the line saying who sees the answer. */
export function BusinessFunctionForm({ value }: { value: BusinessFunction | null }) {
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState<BusinessFunction | null>(value);
  const [pick, setPick] = useState<string>(value ?? "");
  const save = () => start(async () => {
    try {
      unwrap(await setMyBusinessFunction(pick || null));
      setSaved((pick || null) as BusinessFunction | null);
      toast.success("Saved");
    } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <SettingsSection title="In this Workspace" footer={<>
        <Button type="submit" className="min-h-11" disabled={pending || pick === (saved ?? "")}>Save</Button>
        <SheetClose render={<Button type="button" variant="outline" className="min-h-11" />}>Cancel</SheetClose>
      </>}>
        <Field>
          <FieldLabel htmlFor="business-function">What do you do here?</FieldLabel>
          <NativeSelect id="business-function" value={pick} onChange={(e) => setPick(e.target.value)} disabled={pending} className="w-full">
            <NativeSelectOption value="">Not said</NativeSelectOption>
            {BUSINESS_FUNCTIONS.map((k) => <NativeSelectOption key={k} value={k}>{BUSINESS_FUNCTION_LABELS[k]}</NativeSelectOption>)}
          </NativeSelect>
          <FieldDescription>It stays in this Workspace.</FieldDescription>
        </Field>
      </SettingsSection>
    </form>
  );
}
