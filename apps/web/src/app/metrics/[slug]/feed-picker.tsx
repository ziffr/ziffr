"use client";
// Choosing a Feed (GLOSSARY: Feed) as a Metric's Submitter, for its owner and Editors (spec 0012). Choosing one turns
// the Metric's API Source on; the core checks who may and that the Feed is this workspace's.
import { NativeSelect } from "@/components/ui/native-select";
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { addFeedToMetric, createFeed, removeFeedFromMetric } from "@/app/feed-actions";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PHONE_BUTTON_SM } from "@/app/setup/phone";
import type { StartKind } from "./submitter-controls";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";

/** "Create a Feed…": names a new Feed here, adds it as a Submitter of this Metric, and points to where its key is made. */
function CreateFeed({ metricId, primary }: { metricId: number; primary: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const make = () => start(async () => {
    try {
      const id = unwrap(await createFeed(name)) as string;
      try {
        unwrap(await addFeedToMetric(metricId, id));
        toast.success(`${name.trim()} added`, { description: "Make its key under Connections, Coming in, Feeds, so it can send." });
      } catch (err) {
        toast.error("Made, but not added to this Metric", { description: shown(err) });
      }
      setOpen(false); setName("");
      router.refresh();
    } catch (err) {
      toast.error("Not made", { description: shown(err) });
    }
  });
  return (
    <>
      <Button size="sm" variant={primary ? "default" : "outline"} className={PHONE_BUTTON_SM} onClick={() => setOpen(true)}>Create a Feed…</Button>
      <Dialog open={open} onOpenChange={(o) => { if (!o && !pending) setOpen(false); }}>
        <DialogContent showCloseButton={false}>
          <DialogTitle>Create a Feed</DialogTitle>
          <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); if (name.trim()) make(); }}>
            <p>A Feed sends values from another system, without anyone typing. It is added to this Metric at once. Its key comes next, under <Link href="/connectors/coming-in/feeds" className="underline">Connections, Coming in, Feeds</Link>.</p>
            <label className="block font-medium" htmlFor={`new-feed-${metricId}`}>Name</label>
            <Input id={`new-feed-${metricId}`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. HubSpot" maxLength={80} className="text-base" />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" className={PHONE_BUTTON_SM} disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className={PHONE_BUTTON_SM} disabled={pending || !name.trim()}>{pending ? "Creating…" : "Create and add"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** A select of the workspace's Feeds not yet submitting to this Metric, with an Add button, and a way to make a new one. */
function FeedPicker({ metricId, choices, make }: { metricId: number; choices: { id: string; name: string }[]; make: StartKind }) {
  const [feed, setFeed] = useState(choices[0]?.id ?? "");
  const [pending, start] = useTransition();
  const router = useRouter();
  const none = !choices.length;
  const words = make === "may" ? null : make === "ask" ? "Ask an Owner or Admin to make a Feed." : "A Feed cannot be made here: nothing is connected from this Workspace.";
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
      {none ? (
        <p className="text-xs text-muted-foreground">Values from a Feed: no Feed left to add.{words ? ` ${words}` : ""}</p>
      ) : (
        <>
          <label className="text-xs text-muted-foreground" htmlFor={`feed-${metricId}`}>Values from a Feed</label>
          <NativeSelect size="sm" id={`feed-${metricId}`} value={feed} onChange={(e) => setFeed(e.target.value)}>
            {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
          <Button size="sm" variant="outline" disabled={pending || !feed} onClick={() => start(async () => {
            try {
              unwrap(await addFeedToMetric(metricId, feed));
              toast.success("Feed added", { description: "Its values arrive through the API." });
              router.refresh();
            } catch (err) {
              toast.error("Not added", { description: shown(err) });
            }
          })}>Add</Button>
          {words && <p className="basis-full text-xs text-muted-foreground">{words}</p>}
        </>
      )}
      {make === "may" && <CreateFeed metricId={metricId} primary={none} />}
    </div>
  );
}

/** Under Who submits, for the Metric's owner and Editors: the Feed picker. The n8n and Zapier set-up is not here: a Feed is made on Connections or by Set up. */
export function FeedControls({ metric, choices, taken, make = "ask" }: { metric: { id: number; name: string }; choices: { id: string; name: string }[]; taken: string[]; make?: StartKind }) {
  return <FeedPicker metricId={metric.id} choices={choices.filter((c) => !taken.includes(c.id))} make={make} />;
}

/** Stops a Feed submitting to the Metric, after asking; its earlier values stay. */
export function RemoveFeed({ metricId, feedId, name }: { metricId: number; feedId: string; name: string }) {
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const router = useRouter();
  const remove = async () => {
    if (!(await confirm({ title: `Stop values from ${name}?`, description: "What this Feed sends for the Metric is refused from now on. The values it already sent stay.", confirmLabel: "Remove" }))) return;
    start(async () => {
      try {
        unwrap(await removeFeedFromMetric(metricId, feedId));
        router.refresh();
      } catch (err) {
        toast.error("Not removed", { description: shown(err) });
      }
    });
  };
  return (
    <>
      <Button type="button" variant="link" size="text" disabled={pending} className="text-xs underline max-md:min-h-11 max-md:min-w-11" aria-label={`Stop values from ${name}`} onClick={remove}>Remove</Button>
      {dialog}
    </>
  );
}
