"use client";
// A Pack Draft's file, out and in (spec 0073; GLOSSARY: Pack Draft): Download JSON, Import (from a JSON file or from
// GitHub) for a new draft, and Upload changed JSON and Check GitHub for changes, which list what the file adds, changes
// and removes before anything is replaced.
// Security: the server checks every file and every address; the size look here only spares sending a file too large.
// Every name and message that comes from a file is drawn as plain text.
import { type ComponentProps, type ReactNode, useId, useRef, useState, useTransition } from "react";
import { Download, FolderGit2, RefreshCw, TriangleAlert, Upload } from "lucide-react";
import { toast } from "sonner";
import { checkDraftOnGithub, comparePackDraftFile, downloadPackDraftFile, importDraftFromGithub, replacePackDraftFile, uploadPackDraftFile } from "@/app/pack-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shown, unwrap } from "@/lib/action-error";
import { MENU_PANEL } from "./row-menu";
import { PACK_LIMITS } from "@ziffr/core/pack";
import type { PackDraftOffer, PackDraftProblems, PackDraftUploaded } from "@ziffr/core/pack-draft-upload";

/** A button that asks for a file and hands on its text, exactly as read; a file too large or not UTF-8 text is said. */
function PickFile({ label, name, disabled, variant = "outline", onText }: { label: string; name?: string; disabled: boolean; variant?: "outline" | "ghost"; onText: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > PACK_LIMITS.bytes) return void toast.error("The file was not read", { description: "A Starter Kit Draft holds at most 1 MiB." });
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
      <Button variant={variant} className="h-11" disabled={disabled} aria-label={name && `${label} for ${name}`} onClick={() => input.current?.click()}><Upload aria-hidden /> {label}</Button>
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

/** The top of My Packs: `lead` says what the list is; "Import" offers a JSON file or a file on GitHub, each making a
 * new draft, and stands together with `children`, the way to create one. */
export function NewDraft({ lead, children }: { lead: ReactNode; children: ReactNode }) {
  const ways = useId();
  const [importing, setImporting] = useState(false);
  const [pending, start] = useTransition();
  const [problems, setProblems] = useState<PackDraftProblems["problems"] | null>(null);
  const [asking, setAsking] = useState(false);
  const [address, setAddress] = useState("");
  // Why the address was not taken, said at its field and kept there until the address changes.
  const [refused, setRefused] = useState<string | null>(null);
  const make = (work: () => Promise<PackDraftUploaded>, added: () => void = () => {}, failed: (why: string) => void = (why) => void toast.error("No draft was made", { description: why })) => start(async () => {
    setProblems(null);
    setRefused(null);
    try {
      const done = await work();
      if (done.kind === "problems") return setProblems(done.problems);
      toast.success("Starter Kit Draft added");
      added();
    } catch (e) {
      failed(shown(e));
    }
  });
  const upload = (text: string) => make(async () => unwrap(await uploadPackDraftFile(text)));
  const fetchFile = () => make(
    async () => unwrap(await importDraftFromGithub(address)),
    () => { setAsking(false); setAddress(""); },
    setRefused,
  );
  return (
    <div className="mb-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-sm text-muted-foreground">{lead}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-11" aria-expanded={importing} aria-controls={ways} onClick={() => { setImporting((open) => !open); setAsking(false); }}><Upload aria-hidden /> Import</Button>
          {children}
        </div>
      </div>
      <div id={ways} hidden={!importing} className="flex flex-wrap justify-end gap-2">
        <PickFile label="From a JSON file" disabled={pending} onText={upload} />
        <Button variant="outline" className="h-11" disabled={pending} aria-expanded={asking} onClick={() => setAsking((open) => !open)}><FolderGit2 aria-hidden /> From GitHub</Button>
      </div>
      {asking && (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); fetchFile(); }}>
          <label htmlFor="pack-github-address" className="w-full text-sm font-medium">Address of the file on github.com</label>
          <Input id="pack-github-address" type="url" required maxLength={1000} autoComplete="off" spellCheck={false} aria-describedby={refused ? "pack-github-refused pack-github-hint" : "pack-github-hint"} aria-invalid={!!refused} className="h-11 min-w-0 flex-1 basis-64" value={address} onChange={(e) => { setAddress(e.target.value); setRefused(null); }} />
          <Button type="submit" className="h-11" disabled={pending || !address.trim()}>Import</Button>
          {refused && (
            <p id="pack-github-refused" role="alert" className="flex w-full min-w-0 gap-2 rounded-md border border-destructive/40 p-3 text-sm [overflow-wrap:anywhere]">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> <span className="min-w-0">No draft was made. {refused}</span>
            </p>
          )}
          <p id="pack-github-hint" className="w-full text-sm text-muted-foreground">Public files only. Open the file on GitHub and copy the address from your browser.</p>
        </form>
      )}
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

/** One draft's file actions and `children`, the draft's other ones: with `menu` (what a row's menu gives its panel) they
 * are that panel, else they are always shown. What a new file would do is shown under them and stays when the menu is
 * closed. `fromGithub` offers to check the file the draft was imported from. */
export function DraftFile({ id, name, fromGithub, disabled, menu, children }: { id: string; name: string; fromGithub: boolean; disabled: boolean; menu?: ComponentProps<"div">; children?: ReactNode }) {
  const look = menu ? "ghost" : "outline";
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
  const check = () => run("GitHub was not checked", async () => {
    setOffer(null);
    const { text, offer: found } = unwrap(await checkDraftOnGithub(id));
    setOffer({ text, found });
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
    if (done.kind === "added") toast.success("Starter Kit Draft added");
  });
  const found = offer?.found;
  return (
    <>
      <div {...menu} className={menu ? MENU_PANEL : "flex flex-wrap gap-2"}>
        <Button variant={look} className="h-11" disabled={busy} aria-label={`Download JSON of ${name}`} onClick={download}><Download aria-hidden /> Download JSON</Button>
        <PickFile label="Upload changed JSON" name={name} variant={look} disabled={busy} onText={compare} />
        {fromGithub && <Button variant={look} className="h-auto min-h-11 whitespace-normal" disabled={busy} aria-label={`Check GitHub for changes to ${name}`} onClick={check}><RefreshCw aria-hidden /> Check GitHub for changes</Button>}
        {children}
      </div>
      {found?.kind === "problems" && <Problems problems={found.problems} />}
      {offer && found?.kind === "other-pack" && (
        <div role="region" aria-live="polite" aria-label={`New file for ${name}`} className="w-full min-w-0 space-y-2 rounded-md border p-3 [overflow-wrap:anywhere]">
          <p>This file has a different id, so it counts as another Starter Kit and {name} stays as it is.</p>
          <p>The file, {found.name}: <code className="break-all text-xs">{found.id}</code></p>
          <p>Your draft, {name}: <code className="break-all text-xs">{found.draftPackId}</code></p>
          <div className="flex flex-wrap gap-2">
            <Button className="h-11" disabled={busy} onClick={() => add(offer.text)}>Add as a new draft</Button>
            <Button variant="outline" className="h-11" disabled={busy} onClick={() => setOffer(null)}>Cancel</Button>
          </div>
        </div>
      )}
      {offer && found?.kind === "compared" && (
        <div role="region" aria-live="polite" aria-label={`New file for ${name}`} className="w-full min-w-0 space-y-3 rounded-md border p-3 [overflow-wrap:anywhere]">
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
            {found.unlisted !== "nothing" && <Button className="h-11" disabled={busy} onClick={() => replace(offer.text, found.seen)}>Replace my draft</Button>}
            <Button variant="outline" className="h-11" disabled={busy} onClick={() => setOffer(null)}>{found.unlisted === "nothing" ? "Close" : "Keep my draft"}</Button>
          </div>
        </div>
      )}
    </>
  );
}
