"use client";
// Yes and No for one request (GLOSSARY: Organisation Request; spec 0114). The core decides; this only asks and says what came back.
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { approveRequest, declineRequest } from "./actions";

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
