"use client";
// Yes and No for one request (GLOSSARY: Organisation Request; spec 0114). The core decides; this only asks and says what came back.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { shown, unwrap } from "@/lib/action-error";
import { approveRequest, declineRequest, setAddWithoutAskingSwitch } from "./actions";

/** Approve or decline one request. */
export function AnswerButtons({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2 md:flex-row">
      <Button type="button" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => start(async () => {
        try {
          const done = unwrap(await approveRequest(id));
          if (done.invited === 0) toast.error("Nobody could be invited", { description: done.failed.map((f) => `${f.email}: ${f.reason}`).join(" ") });
          else toast.success(done.failed.length ? `${done.invited} invited. ${done.failed.map((f) => `${f.email}: ${f.reason}`).join(" ")}` : `${done.invited} invited`);
        } catch (err) {
          toast.error("That did not work", { description: shown(err) });
        }
      })}>Say yes</Button>
      <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => start(async () => {
        try {
          unwrap(await declineRequest(id));
          toast.success("Declined. Nothing was sent.");
        } catch (err) {
          toast.error("That did not work", { description: shown(err) });
        }
      })}>Say no</Button>
    </div>
  );
}

/** The Owners' switch "Organisation Admins may add people here without asking": off by default, with the risk in plain words. */
export function AddWithoutAskingSwitch({ on, by, warning }: { on: boolean; by: string | null; warning: string }) {
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState(on);
  const save = (next: boolean) => start(async () => {
    setChecked(next);
    try {
      unwrap(await setAddWithoutAskingSwitch(next));
      toast.success(next ? "Switched on" : "Switched off");
    } catch (err) {
      setChecked(!next);
      toast.error("Not saved", { description: shown(err) });
    }
  });
  return (
    <Card className="gap-2 p-4 text-sm">
      <label className="flex min-h-11 items-center gap-3 font-medium">
        <Checkbox checked={checked} disabled={pending} onCheckedChange={(v) => save(v === true)} />
        Organisation Admins may add people here without asking
      </label>
      <p className="font-medium">{checked ? (by && on ? `On, switched on by ${by}.` : "On.") : "Off."}</p>
      <p className="text-muted-foreground">{warning}</p>
      <p className="text-muted-foreground">Only Members and Guests are added this way, never Owners or Admins. You are told each time, and you can switch it off at any time.</p>
    </Card>
  );
}
