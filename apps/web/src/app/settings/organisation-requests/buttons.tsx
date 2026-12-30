"use client";
// Yes and No for one request (GLOSSARY: Organisation Request; spec 0114). The core decides; this only asks and says what came back.
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { shown, unwrap } from "@/lib/action-error";
import { approveRemoval, approveRequest, declineRequest, setAddWithoutAskingSwitch } from "./actions";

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
  // The new state shows at once; it goes back to the real one when the server refuses (the control stays disabled meanwhile, so no second tap).
  const [saved, setSaved] = useState(on);
  const [checked, setOptimistic] = useOptimistic(saved);
  const save = (next: boolean) => start(async () => {
    setOptimistic(next);
    try {
      unwrap(await setAddWithoutAskingSwitch(next));
      setSaved(next);
      toast.success(next ? "Switched on" : "Switched off");
    } catch (err) {
      toast.error("Not saved", { description: shown(err) });
    }
  });
  return (
    <Card className="gap-2 p-4 text-sm">
      <label className="flex min-h-11 items-center gap-3 font-medium">
        <Checkbox checked={checked} disabled={pending} onCheckedChange={(v) => save(v === true)} />
        Organisation Admins may add people here without asking
      </label>
      <p className="font-medium">{checked ? (by && on && saved ? `On, switched on by ${by}.` : "On.") : "Off."}</p>
      <p className="text-muted-foreground">{warning}</p>
      <p className="text-muted-foreground">Only Members and Guests are added this way, never Owners or Admins. You are told each time, and you can switch it off at any time.</p>
    </Card>
  );
}

/** Remove or Not now for one request to remove a person: the Owner picks who takes over what the person looked after. */
export function RemovalButtons({ id, name, successors, defaultSuccessorId }: { id: number; name: string; successors: { id: string; name: string }[]; defaultSuccessorId: string | null }) {
  const [pending, start] = useTransition();
  const [successor, setSuccessor] = useState(defaultSuccessorId ?? "");
  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm" htmlFor={`successor-${id}`}>Who takes over what {name} looked after</label>
      <NativeSelect id={`successor-${id}`} value={successor} onChange={(e) => setSuccessor(e.target.value)} className="w-full">
        {successors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </NativeSelect>
      <div className="flex flex-col gap-2 md:flex-row">
        <Button type="button" variant="destructive" className="h-auto min-h-11 w-full min-w-0 py-2 break-words whitespace-normal md:h-auto md:min-h-9 md:w-auto" disabled={pending || !successor} onClick={() => start(async () => {
          try {
            unwrap(await approveRemoval(id, successor));
            toast.success(`${name} was removed`);
          } catch (err) {
            toast.error("That did not work", { description: shown(err) });
          }
        })}>Remove {name}</Button>
        <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => start(async () => {
          try {
            unwrap(await declineRequest(id));
            toast.success("Not now. Nothing was changed.");
          } catch (err) {
            toast.error("That did not work", { description: shown(err) });
          }
        })}>Not now</Button>
      </div>
    </div>
  );
}
