"use client";
// Which App Look your screens wear (GLOSSARY: App Look): Ziffr's own or the Workspace's, apart from Light, Dark and High
// contrast above it and from App Content (dashboards and decks) below it. Owners and Admins edit the Workspace's look in a panel over the screen, which wears the draft as they edit.
import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { setAppLookChoice } from "@/app/settings-actions";
import type { AppLook } from "@ziffr/core/app-look";
import type { AppLookChoice } from "@ziffr/core/app-look-choice";
import { AppLookPreview } from "@/components/app-look-preview";
import { SettingsSection } from "@/components/page-templates";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldSet, FieldLegend } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** The choice of App Look as a radio group of previews; `workspace` is the Workspace's look, null where it has none. */
export function AppLookChoiceSection({ workspace, choice, mayEdit, demo }: { workspace: AppLook | null; choice: AppLookChoice; mayEdit: boolean; demo: boolean }) {
  const [chosen, setChosen] = useState(choice);
  const [pending, start] = useTransition();
  const pick = (next: AppLookChoice) => {
    const before = chosen;
    setChosen(next);
    start(async () => {
      try { unwrap(await setAppLookChoice(next)); } catch (err) { setChosen(before); toast.error("Not saved", { description: shown(err) }); }
    });
  };
  // Without a look of its own the Workspace wears Ziffr's, so there is nothing to choose between.
  const options: { id: AppLookChoice; label: string; hint: string; look: AppLook | null }[] = [
    { id: "workspace", label: "Your Workspace's look", hint: workspace ? "The colours and fonts your Workspace chose." : "Your Workspace has not chosen one: this is Ziffr's look.", look: workspace },
    { id: "ziffr", label: "Ziffr's look", hint: "Ziffr's own colours and fonts.", look: null },
  ];
  return (
    <SettingsSection
      id="app-look"
      className="scroll-mt-4"
      title="App Look"
      description={`Ziffr's own screens: the colours, fonts and corners of the screens you work in. Light, dark or high contrast above still decide how light it is; high contrast ignores any look. ${mayEdit ? "" : "Only Owners and Admins change the Workspace's look. "}${demo ? "In the demo this is not saved." : ""}`}
      footer={mayEdit ? <Link href="/settings/appearance?edit-look=1" className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}>{workspace ? "Edit the Workspace's look" : "Start the Workspace's look"}</Link> : undefined}
    >
      <FieldSet disabled={pending}>
        <FieldLegend variant="label" className="sr-only">App Look</FieldLegend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="App Look">
          {options.map((o) => (
            <Button
              key={o.id}
              type="button"
              variant="outline"
              role="radio"
              aria-checked={chosen === o.id}
              onClick={() => pick(o.id)}
              className={cn("h-auto min-h-11 flex-col items-stretch gap-0 whitespace-normal p-2 text-left", chosen === o.id && "border-foreground ring-2 ring-foreground")}
            >
              <AppLookPreview look={o.look} mode="light" />
              <span className="mt-2 block text-sm font-medium">{o.label}</span>
              <span className="block text-xs font-normal text-muted-foreground">{o.hint}</span>
            </Button>
          ))}
        </div>
      </FieldSet>
    </SettingsSection>
  );
}
