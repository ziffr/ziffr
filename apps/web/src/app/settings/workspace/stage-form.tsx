"use client";

// The Workspace's Stage (spec 0136; GLOSSARY: Stage): Build, Test, Live or none, set by an Owner.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { STAGES, STAGE_LABELS, type Stage } from "@ziffr/core/stage";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { shown, unwrap } from "@/lib/action-error";
import { setWorkspaceStage } from "@/app/settings-actions";

/** The Stage choice. `allowed` is the plan's Promotion: without it a Stage can only be taken away. */
export function StageForm({ stage, canEdit, allowed }: { stage: Stage | null; canEdit: boolean; allowed: boolean }) {
  const [value, setValue] = useState<string>(stage ?? "");
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    try {
      unwrap(await setWorkspaceStage(value || null));
      toast.success("Stage saved.");
    } catch (e) {
      toast.error(shown(e));
    }
  });
  const choices = STAGES.filter((s) => allowed || s === stage);
  return (
    <SettingsSection title="Stage" description="A label that says what this Workspace is for, shown in the Workspace switcher and at the top of each page. It forbids nothing.">
      {!canEdit ? (
        <p className="text-sm">{stage ? STAGE_LABELS[stage] : "No Stage"}<span className="block text-muted-foreground">Only an Owner changes it.</span></p>
      ) : !allowed && !stage ? (
        <p className="text-sm text-muted-foreground">Stages are part of the Business plan.</p>
      ) : (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <Field className="w-full sm:w-60">
            <FieldLabel htmlFor="workspace-stage">Stage</FieldLabel>
            <NativeSelect id="workspace-stage" value={value} onChange={(e) => setValue(e.target.value)}>
              <option value="">No Stage</option>
              {choices.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
            </NativeSelect>
          </Field>
          <Button type="submit" disabled={pending || value === (stage ?? "")} className="max-md:min-h-11">Save</Button>
        </form>
      )}
    </SettingsSection>
  );
}
