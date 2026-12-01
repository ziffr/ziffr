"use client";
// The Workspace's switch for sending a value without being asked (spec 0077, ticket #1550; GLOSSARY: Quick add).
// Owners and Admins change it; the core checks again.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { setQuickAdd } from "@/app/settings-actions";

/** "Quick add", with a switch for Owners and Admins and the setting in words for everyone else. */
export function QuickAddForm({ on, canEdit }: { on: boolean; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState(on);
  const save = () => start(async () => {
    try { unwrap(await setQuickAdd(checked)); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  return (
    <section aria-labelledby="quick-add-heading" className="space-y-3 border-t border-border pt-6">
      <div>
        <h2 id="quick-add-heading" className="font-medium">Quick add</h2>
        <p className="text-sm text-muted-foreground">People send a value without being asked, by chat, email or the home page, for the Metrics they submit to. Switching it off does not change replies to requests, or what programs and assistants send by the API.</p>
      </div>
      {canEdit ? (
        <form className="flex flex-wrap items-center gap-x-4 gap-y-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className="flex min-h-8 items-center gap-2 text-sm max-md:min-h-11">
            <Checkbox checked={checked} disabled={pending} onCheckedChange={(v) => setChecked(v === true)} />
            Let people send values without being asked
          </label>
          <Button type="submit" variant="outline" disabled={pending || checked === on}>Save</Button>
        </form>
      ) : (
        <p className="text-sm">Sending values without being asked is {on ? "on" : "off"}.</p>
      )}
    </section>
  );
}
