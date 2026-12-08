"use client";
// Your Tips switch (spec 0091; GLOSSARY: Tip): your own yes or no, shown only where the core offers it.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { shown, unwrap } from "@/lib/action-error";
import { chooseTips } from "@/app/tip-actions";

/** The tick for Tips by email; saved as soon as it changes. */
export function TipsSwitch({ on }: { on: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ticked, setTicked] = useState(on);
  return (
    <label className="flex min-h-11 items-start gap-3 text-sm">
      <Checkbox className="mt-0.5" checked={ticked} disabled={pending} onCheckedChange={(next) => {
        setTicked(next);
        start(async () => {
          try { unwrap(await chooseTips(next, "settings")); toast.success(next ? "Tips will come by email" : "No more tips"); router.refresh(); }
          catch (e) { setTicked(!next); toast.error("Not saved", { description: shown(e) }); }
        });
      }} />
      <span>Tips by email<span className="block text-muted-foreground">Now and then, one thing Ziffr can do that you have not used. More at first, fewer later.</span></span>
    </label>
  );
}
