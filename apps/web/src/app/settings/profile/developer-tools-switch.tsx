"use client";
// "Developer tools" in personal settings (GLOSSARY: Developer tools): whether Developer shows in your menu. It grants nothing.
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { setDeveloperTools } from "@/app/settings-actions";
import { Checkbox } from "@/components/ui/checkbox";
import { shown, unwrap } from "@/lib/action-error";

/** The switch; `on` is what is stored. */
export function DeveloperToolsSwitch({ on }: { on: boolean }) {
  const [pending, start] = useTransition();
  const [checked, show] = useOptimistic(on);
  const save = (next: boolean) => start(async () => {
    show(next);
    try {
      unwrap(await setDeveloperTools(next));
    } catch (e) {
      toast.error("It could not be saved", { description: shown(e) });
    }
  });
  return (
    <section aria-labelledby="developer-tools" className="space-y-1">
      <h2 id="developer-tools" className="font-medium">Developer tools</h2>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={checked} disabled={pending} onCheckedChange={(next) => save(next === true)} />
        <span>Adds Developer to your menu. Only you see the change.</span>
      </label>
    </section>
  );
}
