"use client";
// "Load a look file" on both tabs of Appearance (GLOSSARY: App Look, App Content): paste or upload, see what is wrong,
// and save it at once as one more look. SECURITY: the file is untrusted. It is checked here to help the person and again
// by the core on the server; its words are only ever drawn as text.
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

/** One thing that is wrong with a file. */
export type LookProblem = { message: string; line?: number | null; path?: string };

/** The dialog. `check` reads the text as it is typed (with the name of the uploaded file, if any): the look's name when it
 * passes, else its problems. `onSave` saves it and answers the server's problems (empty: nothing to list). */
export function LoadLookDialog({ hint, placeholder, maxBytes, check, onSave, onClose }: {
  hint: string; placeholder: string; maxBytes: number;
  check: (text: string, file: string | null) => { name?: string; problems: LookProblem[] };
  onSave: (text: string, file: string | null) => Promise<LookProblem[]>;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<string | null>(null);
  const [refused, setRefused] = useState<LookProblem[] | null>(null);
  const [busy, run] = useTransition();
  const picker = useRef<HTMLInputElement>(null);
  const checked = useMemo(() => (text.trim() ? check(text, file) : null), [text, file, check]);
  const problems = refused?.length ? refused : (checked?.problems ?? []);
  const passes = checked !== null && !checked.problems.length;
  const read = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > maxBytes) { toast.error("Not read", { description: `That file is ${f.size.toLocaleString("en")} bytes; a look file has at most ${maxBytes.toLocaleString("en")}.` }); return; }
    const content = await f.text();
    setRefused(null); setFile(f.name); setText(content);
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent size="lg">
        <DialogTitle>Load a look file</DialogTitle>
        <p className="text-sm text-muted-foreground">{hint}</p>
        <Textarea aria-label="The look file" value={text} onChange={(e) => { setRefused(null); setText(e.target.value); }} rows={10} spellCheck={false} className="max-h-[40vh] font-mono text-xs max-lg:text-base" placeholder={placeholder} />
        {problems.length > 0 && (
          <ul aria-live="polite" className="space-y-0.5 break-words text-xs text-destructive">
            {problems.slice(0, 20).map((p, i) => <li key={i}>{p.line ? `Line ${p.line}: ` : ""}{p.path ? <code>{p.path}</code> : null}{p.path ? " " : ""}{p.message}</li>)}
            {problems.length > 20 && <li>…and {problems.length - 20} more.</li>}
          </ul>
        )}
        {passes && <p aria-live="polite" className="break-words text-xs text-muted-foreground">“{checked.name}” passes the checks.</p>}
        <div className="flex flex-wrap gap-2">
          <input ref={picker} type="file" accept="application/json,.json" className="hidden" aria-label="Look file to upload" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
          <Button type="button" variant="outline" size="sm" onClick={() => picker.current?.click()} className="max-lg:min-h-11"><Upload aria-hidden /> Upload a file</Button>
          <Button type="button" size="sm" disabled={!passes || busy} onClick={() => run(async () => setRefused(await onSave(text, file)))} className="max-lg:min-h-11"><Plus aria-hidden /> Add to the Workspace</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
