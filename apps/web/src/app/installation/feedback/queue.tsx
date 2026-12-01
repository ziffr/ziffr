"use client";
// The review queue's table (spec 0049, ticket #919; GLOSSARY: Feedback): one row per waiting feedback with Approve,
// Edit and approve, and Reject with a required reason. The core checks who may and what is valid; this only sends it.
// The words are people's and are shown as text only.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { approveFeedbackAction, rejectFeedbackAction } from "@/app/installation-feedback-actions";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/** One waiting feedback as the queue gets it: no person, no Workspace. */
type Item = { id: string; kind: string; words: string; route: string | null; appVersion: string | null; createdAt: string };
type Mode = "edit" | "reject" | null;

/** The queue: a table of what waits, or a line saying nothing does. */
export function ReviewQueue({ items }: { items: Item[] }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Nothing is waiting for review.</p>;
  return (
    <div className="relative overflow-x-auto">
      <Table className="w-full min-w-[40rem] text-left text-sm">
        <caption className="sr-only">Feedback waiting for review, oldest first</caption>
        <TableHeader className="whitespace-normal text-xs text-muted-foreground">
          <TableRow><TableHead scope="col" className="whitespace-normal py-2 pr-3">Kind</TableHead><TableHead scope="col" className="whitespace-normal py-2 pr-3">Words</TableHead><TableHead scope="col" className="whitespace-normal py-2 pr-3">Page</TableHead><TableHead scope="col" className="whitespace-normal py-2 pr-3">Version</TableHead><TableHead scope="col" className="whitespace-normal py-2 pr-3">Sent</TableHead><TableHead scope="col" className="whitespace-normal py-2"><span className="sr-only">Decide</span></TableHead></TableRow>
        </TableHeader>
        <TableBody className="divide-y divide-[var(--border)]">
          {items.map((item) => <Row key={item.id} item={item} />)}
        </TableBody>
      </Table>
    </div>
  );
}

function Row({ item }: { item: Item }) {
  const [mode, setMode] = useState<Mode>(null);
  const [words, setWords] = useState(item.words);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function send(call: () => Promise<{ error: string } | { ok: true } | undefined>, done: string) {
    start(async () => {
      const r = await call();
      if (r && "error" in r) { setError(r.error); return; }
      toast.success(done);
      router.refresh();
    });
  }
  const cancel = () => { setMode(null); setError(null); };

  return (
    <TableRow className="align-top">
      <TableCell className="py-3 pr-3 whitespace-nowrap">{item.kind}</TableCell>
      <TableCell className="whitespace-normal py-3 pr-3 max-w-[36ch]">
        {mode === "edit" ? (
          <Textarea aria-label="Words, edited" value={words} onChange={(e) => { setWords(e.target.value); setError(null); }} maxLength={2000} rows={4} />
        ) : (
          <span className="whitespace-pre-wrap break-words">{item.words}</span>
        )}
        {mode === "reject" && (
          <label className="mt-2 block text-xs text-muted-foreground">Reason (the person reads it)
            <Textarea value={reason} onChange={(e) => { setReason(e.target.value); setError(null); }} maxLength={500} rows={2} className="mt-1 text-foreground" />
          </label>
        )}
        {error && <span role="alert" className="mt-2 block text-sm text-destructive">{error}</span>}
      </TableCell>
      <TableCell className="whitespace-normal py-3 pr-3 font-mono text-xs break-all">{item.route ?? "—"}</TableCell>
      <TableCell className="py-3 pr-3 whitespace-nowrap">{item.appVersion ?? "—"}</TableCell>
      <TableCell className="py-3 pr-3 whitespace-nowrap">{item.createdAt}</TableCell>
      <TableCell className="whitespace-normal py-3">
        <div className="flex flex-wrap justify-end gap-2">
          {mode === null && (
            <>
              <Button size="sm" disabled={pending} onClick={() => send(() => approveFeedbackAction(item.id), "Approved. It will be filed.")}>Approve</Button>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => setMode("edit")}>Edit</Button>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => setMode("reject")}>Reject</Button>
            </>
          )}
          {mode === "edit" && (
            <>
              <Button size="sm" disabled={pending || words.trim() === ""} onClick={() => send(() => approveFeedbackAction(item.id, words), "Edited and approved. The person is told.")}>Approve edited words</Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={cancel}>Cancel</Button>
            </>
          )}
          {mode === "reject" && (
            <>
              <Button size="sm" variant="destructive" disabled={pending || reason.trim() === ""} onClick={() => send(() => rejectFeedbackAction(item.id, reason), "Rejected. The person is told why.")}>Reject with this reason</Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={cancel}>Cancel</Button>
            </>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
