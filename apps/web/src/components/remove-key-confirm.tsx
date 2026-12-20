// The confirmation before a Model Key is removed (GLOSSARY: Model Key), the same for a Workspace's key and the Organisation's: what removing does,
// then "Yes, remove it" or "Keep it". The caller says what happens; the core decides whether it may.
import { Button } from "@/components/ui/button";

/** The remove-the-key confirmation box: the question in words, and the two answers. */
export function RemoveKeyConfirm({ question, pending, onYes, onKeep }: { question: string; pending: boolean; onYes: () => void; onKeep: () => void }) {
  return (
    <div role="alertdialog" aria-label="Remove the key" className="flex flex-col gap-2 rounded-md border p-3 text-sm">
      <p>{question}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="destructive" className="min-h-11" disabled={pending} onClick={onYes}>Yes, remove it</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={onKeep}>Keep it</Button>
      </div>
    </div>
  );
}
