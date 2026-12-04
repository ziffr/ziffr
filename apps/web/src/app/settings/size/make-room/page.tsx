// Make room (spec 0029, ticket #270; GLOSSARY: Archived Metric, Size): Ziffr Cloud sends an Owner here before a
// smaller Size, with the number of Metrics it allows (?to=50). The page names the Metrics to archive, the ones whose
// latest value is oldest first, ticked until enough are. Owners and Admins only; only Metrics they see.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { makeRoomPlan, roomTarget } from "@ziffr/core/make-room";
import { FormPage } from "@/components/page-templates";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { MakeRoomForm } from "./form";

export default async function MakeRoomPage({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  const [sp, actor, demo] = await Promise.all([searchParams, currentActor(), isDemo()]);
  if (demo) notFound();
  let plan;
  try {
    let to: number;
    try {
      to = roomTarget(sp.to);
    } catch (e) {
      // Opened without a number of Metrics (a bookmark, the address typed): say what this page is for to those who may use it.
      if (e instanceof Forbidden && !actor.key && (actor.role === "owner" || actor.role === "admin")) {
        return (
          <FormPage title="Make room" keepOnPhone sub="Archive Metrics to fit a smaller Size.">
            <div className="space-y-4 text-sm">
              <p>This page opens from the Size and usage card, when you choose a smaller Size: it then names the Metrics to archive so the Workspace fits.</p>
              <p><Link href="/settings/workspace#size" className="inline-flex min-h-11 items-center underline underline-offset-2">Go to Size and usage</Link></p>
            </div>
          </FormPage>
        );
      }
      throw e;
    }
    plan = await makeRoomPlan(actor, to);
  } catch (e) {
    if (e instanceof Forbidden) notFound();
    throw e;
  }
  const n = (x: number) => x.toLocaleString("en-US");
  return (
    <FormPage title="Make room" keepOnPhone sub={`The smaller Size allows ${n(plan.to)} Metrics. This Workspace holds ${n(plan.metrics)}, Archived Metrics not counted.`}>
      <div className="space-y-4 text-sm">
        {plan.need === 0 ? (
          <p>It fits already: nothing needs to be archived. <Link href="/settings/workspace#size" className="underline underline-offset-2">Back to Size and usage</Link></p>
        ) : (
          <>
            <p>Archive {n(plan.need)} Metric{plan.need === 1 ? "" : "s"} to fit. The ones whose latest value is oldest are ticked first; change the ticks as you like.</p>
            {plan.hidden > 0 && <p className="text-[var(--foreground)]">{n(plan.hidden)} more Metric{plan.hidden === 1 ? " is" : "s are"} not shared with you; only their owners can archive them.</p>}
            <MakeRoomForm offered={plan.offered} ticked={plan.ticked} need={plan.need} />
          </>
        )}
      </div>
    </FormPage>
  );
}
