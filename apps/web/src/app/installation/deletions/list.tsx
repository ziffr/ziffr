"use client";
// The waiting deletions as a table (spec 0084 ticket B16; GLOSSARY: Workspace Deletion Request, Deleted person): one row per
// request with its day, who asked and a Cancel. It holds only what the page shows; the core decides.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { WaitingDeletion } from "@ziffr/core/installation-deletions";
import { cancelWaitingDeletion } from "@/app/installation-actions";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PanelBadge } from "../panel-list";

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso));

/** The table, soonest day first, or a plain line when nothing waits. */
export function DeletionList({ rows }: { rows: WaitingDeletion[] }) {
  if (!rows.length) return <p className="text-sm">Nothing waits to be deleted.</p>;
  return (
    <Table aria-label="Waiting deletions" className="text-sm">
      <TableHeader><TableRow><TableHead>Of</TableHead><TableHead>Name</TableHead><TableHead>Day</TableHead><TableHead>Asked by</TableHead><TableHead>Status</TableHead><TableHead className="w-24"><span className="sr-only">Cancel</span></TableHead></TableRow></TableHeader>
      <TableBody>{rows.map((r) => <Row key={`${r.kind}:${r.id}`} row={r} />)}</TableBody>
    </Table>
  );
}

function Row({ row: r }: { row: WaitingDeletion }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const cancel = () => start(async () => {
    const res = await cancelWaitingDeletion(r.kind, r.id);
    if ("error" in res) { toast.error("Not done", { description: res.error }); return; }
    toast.success("The request is cancelled.");
    router.refresh();
  });
  return (
    <TableRow>
      <TableCell>{r.kind === "person" ? "Account" : "Workspace"}</TableCell>
      <TableCell className="max-w-56 truncate font-medium" title={r.label}>{r.label}</TableCell>
      <TableCell className="whitespace-nowrap">{day(r.runAt)}</TableCell>
      <TableCell>{r.askedBy}</TableCell>
      <TableCell><PanelBadge>{r.status === "running" ? "Running now" : "Waiting"}</PanelBadge></TableCell>
      <TableCell><Button type="button" variant="outline" size="sm" disabled={pending || r.status === "running"} aria-label={`Cancel the deletion of ${r.label}`} onClick={cancel}>Cancel</Button></TableCell>
    </TableRow>
  );
}
