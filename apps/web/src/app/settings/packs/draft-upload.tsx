"use client";
// A Pack Draft's file, out and in (spec 0073; GLOSSARY: Pack Draft): Download JSON, Upload a JSON file for a new draft,
// and Upload changed JSON, which lists what the file adds, changes and removes before anything is replaced.
// Security: the server checks every file; the size look here only spares sending one too large. Every name and message
// that comes from a file is drawn as plain text.
import { type ReactNode, useRef, useState, useTransition } from "react";
import { Download, TriangleAlert, Upload } from "lucide-react";
import { toast } from "sonner";
import { comparePackDraftFile, downloadPackDraftFile, replacePackDraftFile, uploadPackDraftFile } from "@/app/pack-actions";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { PACK_LIMITS } from "@ziffr/core/pack";
import type { PackDraftOffer, PackDraftProblems } from "@ziffr/core/pack-draft-upload";

/** A button that asks for a file and hands on its text, exactly as read; a file too large or not UTF-8 text is said. */
function PickFile({ label, name, disabled, onText }: { label: string; name?: string; disabled: boolean; onText: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > PACK_LIMITS.bytes) return void toast.error("The file was not read", { description: "A Pack Draft holds at most 1 MiB." });
    let text: string;
    try {
      // Fatal, so that bytes that are no UTF-8 are refused and never silently replaced.
      text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    } catch {
      return void toast.error("The file was not read", { description: "This file holds characters that are no text." });
    }
    onText(text);
  };
  return (
    <>
      <input ref={input} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      <Button variant="outline" disabled={disabled} aria-label={name && `${label} for ${name}`} onClick={() => input.current?.click()}><Upload aria-hidden /> {label}</Button>
    </>
  );
}

/** Every problem of a file that was not taken, each with its line. */
function Problems({ problems }: { problems: PackDraftProblems["problems"] }) {
  return (
    <div role="alert" className="w-full min-w-0 space-y-1 rounded-md border border-destructive/40 p-3 text-sm [overflow-wrap:anywhere]">
      <p className="flex items-center gap-2 font-medium"><TriangleAlert aria-hidden className="size-4 shrink-0" /> Nothing was changed. The file has {problems.length === 1 ? "a problem" : `${problems.length} problems`}.</p>
      <ul className="max-h-72 space-y-1 overflow-y-auto">
        {problems.map((p, i) => (
          <li key={i}>{p.line !== null && `Line ${p.line}: `}{p.path && <code className="text-xs">{p.path} </code>}{p.message}</li>
        ))}
      </ul>
    </div>
  );
}

/** "Upload a JSON file": makes a new draft of a file. */
export function UploadNewDraft() {
  const [pending, start] = useTransition();
  const [problems, setProblems] = useState<PackDraftProblems["problems"] | null>(null);
  const upload = (text: string) => start(async () => {
    setProblems(null);
    try {
      const done = unwrap(await uploadPackDraftFile(text));
      if (done.kind === "problems") setProblems(done.problems);
      else toast.success("Pack Draft added");
    } catch (e) {
      toast.error("No draft was made", { description: shown(e) });
    }
  });
  return (
    <div className="mb-3 space-y-2">
      <PickFile label="Upload a JSON file" disabled={pending} onText={upload} />
      {problems && <Problems problems={problems} />}
    </div>
  );
}

const GROUPS = [["removed", "Removes"], ["changed", "Changes"], ["added", "Adds"]] as const;
const UNLISTED = {
  nothing: "The file is the same as your draft. There is nothing to replace.",
  layout: "Only the layout of the text differs, such as spaces or the order of fields.",
  order: "No item is added, changed or removed. Only the order of items, or an empty list, differs.",
} as const;

/** One draft's file actions, with what an uploaded file would do shown under them. `children` are the draft's other
 * buttons. */
export function DraftFile({ id, name, disabled, children }: { id: string; name: string; disabled: boolean; children: ReactNode }) {
  const [pending, start] = useTransition();
  const [offer, setOffer] = useState<{ text: string; found: PackDraftOffer } | null>(null);
  const busy = disabled || pending;
  const run = (failed: string, work: () => Promise<void>) => start(async () => {
    try {
      await work();
    } catch (e) {
      toast.error(failed, { description: shown(e) });
    }
  });
  const download = () => run("The draft could not be downloaded", async () => {
    const file = unwrap(await downloadPackDraftFile(id));
    const url = URL.createObjectURL(new Blob([file.document], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: file.fileName }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const compare = (text: string) => run("The file could not be compared", async () => {
    setOffer(null);
    setOffer({ text, found: unwrap(await comparePackDraftFile(id, text)) });
  });
  const replace = (text: string, seen: string) => run("Your draft was not replaced", async () => {
    try {
      const done = unwrap(await replacePackDraftFile(id, text, seen));
      setOffer(done.kind === "problems" ? { text, found: done } : null);
      if (done.kind === "replaced") toast.success("Your draft is replaced");
    } catch (e) {
      // The list shown may be out of date, so it goes.
      setOffer(null);
      throw e;
    }
  });
  const add = (text: string) => run("No draft was made", async () => {
    const done = unwrap(await uploadPackDraftFile(text));
    setOffer(done.kind === "problems" ? { text, found: done } : null);
    if (done.kind === "added") toast.success("Pack Draft added");
  });
  const found = offer?.found;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} aria-label={`Download JSON of ${name}`} onClick={download}><Download aria-hidden /> Download JSON</Button>
        <PickFile label="Upload changed JSON" name={name} disabled={busy} onText={compare} />
        {children}
      </div>
      {found?.kind === "problems" && <Problems problems={found.problems} />}
      {offer && found?.kind === "other-pack" && (
        <div role="region" aria-live="polite" aria-label={`Uploaded file for ${name}`} className="w-full min-w-0 space-y-2 rounded-md border p-3 [overflow-wrap:anywhere]">
          <p>This file is another Pack: {found.name}. {name} stays as it is.</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => add(offer.text)}>Add as a new draft</Button>
            <Button variant="outline" disabled={busy} onClick={() => setOffer(null)}>Cancel</Button>
          </div>
        </div>
      )}
      {offer && found?.kind === "compared" && (
        <div role="region" aria-live="polite" aria-label={`Uploaded file for ${name}`} className="w-full min-w-0 space-y-3 rounded-md border p-3 [overflow-wrap:anywhere]">
          <p className="font-medium">What the file does to {name}</p>
          {found.unlisted && <p>{UNLISTED[found.unlisted]}</p>}
          {GROUPS.map(([change, title]) => {
            const items = found.changes.filter((c) => c.change === change);
            if (!items.length) return null;
            return (
              <div key={change}>
                <h3 className={change === "removed" ? "font-medium text-destructive" : "font-medium"}>{title} ({items.length})</h3>
                <ul className="mt-1 space-y-1">
                  {items.map((c, i) => (
                    <li key={i}>
                      <span className="text-muted-foreground">{c.part}:</span> {c.name}
                      {c.takesOut.length > 0 && <span className="text-destructive"> (takes out {c.takesOut.join(", ")})</span>}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <div className="flex flex-wrap gap-2">
            {found.unlisted !== "nothing" && <Button disabled={busy} onClick={() => replace(offer.text, found.seen)}>Replace my draft</Button>}
            <Button variant="outline" disabled={busy} onClick={() => setOffer(null)}>{found.unlisted === "nothing" ? "Close" : "Keep my draft"}</Button>
          </div>
        </div>
      )}
    </>
  );
}
