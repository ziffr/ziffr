"use client";
// The upload and preview of a tree file (spec 0131; GLOSSARY: Hierarchy). The file's text lives only in this component
// between the preview and the confirm; the server reads it both times and refuses a confirm that would differ.
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { createTree, previewTree } from "@/app/hierarchy-actions";
import { readFile } from "@/app/paste-values/read-file";
import { PHONE_BUTTON, PHONE_BUTTON_SM } from "@/app/setup/phone";
import { isActionError } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import type { TreePreview } from "@ziffr/ee-hierarchies";

/** Name, first month and file; then the tree as it would be made. */
export function TreeFileScreen({ thisYear }: { thisYear: string }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [name, setName] = useState("");
  const [from, setFrom] = useState(thisYear);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [preview, setPreview] = useState<TreePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Any change makes the preview out of date.
  const changed = () => { setPreview(null); setError(null); };

  const choose = (chosen: File | undefined) => {
    changed(); setFile(null);
    if (!chosen) return;
    start(async () => {
      const read = await readFile(chosen);
      if (read.ok) setFile({ name: chosen.name, text: read.text });
      else setError(read.error);
    });
  };

  const show = () => start(async () => {
    const answer = await previewTree({ name, from, file: file?.text });
    if (isActionError(answer)) setError(answer.error);
    else setPreview(answer as TreePreview);
  });

  const make = () => start(async () => {
    if (!preview) return;
    const answer = await createTree({ name, from, file: file?.text, previewKey: preview.previewKey });
    if (isActionError(answer)) setError(answer.error);
    else { toast.success("Hierarchy created."); router.push(`/hierarchies/${(answer as { id: string }).id}`); }
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-4">
          <p className="text-sm">One row per item, with its parent and its owner&apos;s email. The top item has no parent.</p>
          <a href="/hierarchies/new/template" download className={cn(buttonVariants({ variant: "outline" }), PHONE_BUTTON_SM)}><Download aria-hidden /> Download an example</a>
          <div className="space-y-1">
            <Label htmlFor="tree-name">Name</Label>
            <Input id="tree-name" value={name} maxLength={120} placeholder="Sales" onChange={(e) => { setName(e.target.value); changed(); }} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="tree-from">Starts in</Label>
            <Input id="tree-from" type="month" value={from} onChange={(e) => { setFrom(e.target.value); changed(); }} />
          </div>
          <div className="space-y-2">
            <input ref={input} type="file" accept=".csv,text/csv,text/plain" className="sr-only" aria-label="CSV file" disabled={pending} onChange={(e) => choose(e.target.files?.[0])} />
            <Button type="button" variant="outline" className={PHONE_BUTTON_SM} disabled={pending} onClick={() => input.current?.click()}><Upload aria-hidden /> Choose your file</Button>
            {file && <p className="break-all text-sm text-muted-foreground">{file.name}</p>}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {!preview && <Button type="button" className={PHONE_BUTTON} disabled={pending || !file || !name.trim()} onClick={show}>Show the preview</Button>}
        </CardContent>
      </Card>

      {preview && (
        <Card>
          <CardHeader><CardTitle>{preview.name}: {preview.items.length === 1 ? "1 item" : `${preview.items.length} items`}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {preview.notes.map((n) => <p key={n} className="break-words text-sm text-muted-foreground">{n}</p>)}
            <ul className="space-y-1 text-sm">
              {preview.items.map((i) => (
                <li key={i.name} style={{ paddingLeft: `${(i.level - 1) * 0.75}rem` }} className="break-words">
                  <span className="font-medium">{i.name}</span> <span className="text-muted-foreground">{i.parent ? `under ${i.parent}, ` : "at the top, "}owned by {i.ownerName}</span>
                </li>
              ))}
            </ul>
            <Button type="button" className={PHONE_BUTTON} disabled={pending} onClick={make}>Make this Hierarchy</Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
