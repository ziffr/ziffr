"use client";

// Demo Data of a Partner Kit (GLOSSARY: Demo Data; spec 0005), for an Owner: choose a demo.json, fill, remove.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shown, unwrap } from "@/lib/action-error";
import { fillDemoData, removeDemoData } from "@/app/settings-actions";

/** `canFill` needs the Partner Edition and a Workspace without real values; `holds` offers the removal to any plan. */
export function DemoDataSection({ canFill, holds }: { canFill: boolean; holds: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const run = (work: () => Promise<void>) => start(async () => {
    try {
      await work();
    } catch (e) {
      toast.error(shown(e));
    }
  });
  const button = "self-start max-md:min-h-11";
  return (
    <div id="demo-data">
      <SettingsSection title="Demo data" description="Made-up numbers, targets and comments from a partner kit, to show how the Workspace works. They are marked as made up and can be removed. Until then nothing is sent, pushed or offered to another Workspace; View Links say that the numbers are made up, and downloads leave them out.">
        {canFill && (
          <>
            <label className="flex flex-col gap-1 text-sm">
              The kit&apos;s demo.json file
              <Input type="file" accept=".json,application/json" className="max-md:min-h-11 max-md:text-base" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <Button className={button} disabled={pending || !file} onClick={() => run(async () => {
              // Checked again on the server; this only spares sending a file that cannot pass.
              if (file!.size > 262_144) throw new Error("A demo.json is at most 256 KB.");
              const done = unwrap(await fillDemoData(await file!.text()));
              setMissing(done.missing);
              toast.success(`Added ${done.values} made-up values, ${done.targets} targets and ${done.comments} comments.`);
            })}>Fill with demo data</Button>
            {missing.length > 0 && <p className="break-words text-sm">No Metric here fits: {missing.join(", ")}.</p>}
          </>
        )}
        {holds && (
          <>
            <p className="text-sm">This Workspace holds demo data. Removing it keeps everything you changed or replied to.</p>
            <Button variant="outline" className={button} disabled={pending} onClick={() => run(async () => {
              const gone = unwrap(await removeDemoData());
              toast.success(`Removed ${gone.values} values, ${gone.targets} targets and ${gone.comments} comments.`);
            })}>Remove demo data</Button>
          </>
        )}
      </SettingsSection>
    </div>
  );
}
