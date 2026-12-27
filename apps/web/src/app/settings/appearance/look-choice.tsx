"use client";
// Which colours your screens wear in this Workspace (GLOSSARY: App Look): the applied look, Ziffr's own or any saved
// look, apart from Light, Dark and High contrast (the account menu). Owners and Admins manage the saved looks on the App tab.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { setAppLookChoice } from "@/app/settings-actions";
import type { AppLook } from "@ziffr/core/app-look";
import type { AppLookChoice, SavedAppLook } from "@ziffr/core/app-look-choice";
import { AppLookPreview } from "@/components/app-look-preview";
import { SettingsSection } from "@/components/page-templates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldSet, FieldLegend } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** The choice of App Look as a radio group of previews; `workspace` is the applied look, null where none is applied. */
export function AppLookChoiceSection({ workspace, looks, choice, demo }: { workspace: AppLook | null; looks: SavedAppLook[]; choice: AppLookChoice; demo: boolean }) {
  const [picked, setChosen] = useState(choice);
  const [pending, start] = useTransition();
  const pick = (next: AppLookChoice) => {
    const before = picked;
    setChosen(next);
    start(async () => {
      try { unwrap(await setAppLookChoice(next)); } catch (err) { setChosen(before); toast.error("Not saved", { description: shown(err) }); }
    });
  };
  // Without an applied look the Workspace wears Ziffr's. A saved look that cannot be read is not offered.
  const options: { id: AppLookChoice; label: string; hint: string; look: AppLook | null }[] = [
    { id: "workspace", label: "Your Workspace's look", hint: workspace ? "The colours and fonts your Workspace chose." : "Your Workspace has not chosen one: this is Ziffr's look.", look: workspace },
    { id: "ziffr", label: "Ziffr's look", hint: "Ziffr's own colours and fonts.", look: null },
    ...looks.filter((l) => l.look).map((l) => ({ id: l.id, label: l.name, hint: l.applied ? "A saved look, applied now." : "A saved look.", look: l.look })),
  ];
  // A chosen look that is deleted meanwhile reads as the Workspace's, as the core reads it.
  const chosen = options.some((o) => o.id === picked) ? picked : "workspace";
  return (
    <SettingsSection
      id="app-look"
      className="scroll-mt-4"
      title={<>Colours <Badge variant="outline" className="ml-1 align-middle">Only for you</Badge></>}
      description={`What your own screens wear in this Workspace: its look, Ziffr's or a saved one. High contrast ignores all of them.${demo ? " In the demo this is not saved." : ""}`}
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
              <span className="mt-2 block break-words text-sm font-medium">{o.label}</span>
              <span className="block text-xs font-normal text-muted-foreground">{o.hint}</span>
            </Button>
          ))}
        </div>
      </FieldSet>
    </SettingsSection>
  );
}
