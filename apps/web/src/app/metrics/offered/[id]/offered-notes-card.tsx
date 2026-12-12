"use client";
// Notes and questions on an Offered Metric (GLOSSARY: Value Note, Thread, Offered Metric; spec 0100, issue #2524). What is written here belongs
// to this Workspace: the Workspace that offers the number never sees it. Words come from the core's answers; nothing is made up here.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { OfferedNotes, OfferedNoteEntry } from "@ziffr/core/offered-notes";
import { periodLabel, type YearStart } from "@ziffr/core/periods";
import type { Period } from "@ziffr/core/types";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { addNote, deleteNote, replyThread, startThread } from "./notes-actions";

type Props = { id: number; notes: OfferedNotes; periods: string[]; period: Period; yearStart: YearStart };

/** The card: Value Notes by period, and Threads with replies. */
export function OfferedNotesCard({ id, notes, periods, period, yearStart }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [said, setSaid] = useState<string | null>(null);
  const [pick, setPick] = useState(periods.at(-1) ?? "");
  const [text, setText] = useState("");
  const [asking, setAsking] = useState("");
  const [replies, setReplies] = useState<Record<number, string>>({});
  const label = (p: string) => periodLabel(p, period, yearStart);
  const run = (go: () => Promise<unknown>, then?: () => void) => start(async () => {
    const r = (await go()) as { error?: string } | undefined;
    if (r?.error) { setSaid(r.error); return; }
    setSaid(null); then?.(); router.refresh();
  });
  const remove = (e: OfferedNoteEntry) => e.mayDelete && <Button type="button" variant="ghost" size="sm" disabled={pending} className="max-sm:h-11" onClick={() => run(() => deleteNote(id, e.id))}>Delete</Button>;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-xs text-muted-foreground">Only people in this Workspace read these. The Workspace that offers the number does not.</p>
      <section aria-label="Notes on a period" className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Notes on a value</h3>
        {notes.notes.length === 0 && <p className="text-sm text-muted-foreground">No notes yet.</p>}
        <ul className="flex flex-col gap-2">
          {notes.notes.map((n) => (
            <li key={n.id} className="min-w-0 break-words rounded-[var(--radius-control)] border border-border p-2 text-sm">
              <span className="text-xs text-muted-foreground">{label(n.period)}, {n.author}</span>
              <p className="whitespace-pre-wrap">{n.words}</p>
              {remove(n)}
            </li>
          ))}
        </ul>
        {periods.length > 0 && (
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); run(() => addNote(id, pick, text), () => setText("")); }}>
            <NativeSelect aria-label="Period" value={pick} onChange={(e) => setPick(e.target.value)} className="min-w-0 max-w-full">
              {[...periods].reverse().map((p) => <NativeSelectOption key={p} value={p}>{label(p)}</NativeSelectOption>)}
            </NativeSelect>
            <Textarea aria-label="Note" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={2} className="text-base" />
            <Button type="submit" variant="outline" disabled={pending || !text.trim()} className="self-start max-sm:h-11">Add note</Button>
          </form>
        )}
      </section>
      <section aria-label="Questions" className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Questions</h3>
        {notes.threads.length === 0 && <p className="text-sm text-muted-foreground">No questions yet.</p>}
        <ul className="flex flex-col gap-3">
          {notes.threads.map((t) => (
            <li key={t.id} className="min-w-0 break-words rounded-[var(--radius-control)] border border-border p-2 text-sm">
              <span className="text-xs text-muted-foreground">{t.period ? `${label(t.period)}, ` : ""}{t.author}</span>
              <p className="whitespace-pre-wrap">{t.words}</p>
              {remove(t)}
              <ul className="mt-2 flex flex-col gap-1.5 border-l border-border pl-3">
                {t.replies.map((r) => (
                  <li key={r.id}><span className="text-xs text-muted-foreground">{r.author}</span><p className="whitespace-pre-wrap">{r.words}</p>{remove(r)}</li>
                ))}
              </ul>
              <form className="mt-2 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); run(() => replyThread(id, t.id, replies[t.id] ?? ""), () => setReplies({ ...replies, [t.id]: "" })); }}>
                <Textarea aria-label="Reply" value={replies[t.id] ?? ""} onChange={(e) => setReplies({ ...replies, [t.id]: e.target.value })} maxLength={2000} rows={2} className="text-base" />
                <Button type="submit" variant="outline" disabled={pending || !(replies[t.id] ?? "").trim()} className="self-start max-sm:h-11">Reply</Button>
              </form>
            </li>
          ))}
        </ul>
        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); run(() => startThread(id, asking, pick || undefined), () => setAsking("")); }}>
          <Textarea aria-label="Question" placeholder="Ask your colleagues about this number" value={asking} onChange={(e) => setAsking(e.target.value)} maxLength={2000} rows={2} className="text-base" />
          <Button type="submit" variant="outline" disabled={pending || !asking.trim()} className="self-start max-sm:h-11">Ask</Button>
        </form>
      </section>
      {said && <p role="status" className="text-sm text-muted-foreground">{said}</p>}
    </div>
  );
}
