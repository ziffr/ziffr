"use client";
// "Import from file" in the Packs page's header (spec 0030; GLOSSARY: Pack, Preview): adding a Pack from a file. The
// server checks the whole file and its Preview is shown before anything is added; what is wrong with it is listed under
// the button. The page offers it to Owners and Admins only, and the core checks that again.
import { useRef, useState, useTransition } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { PACK_LIMITS } from "@ziffr/core/pack";
import type { Problem } from "@ziffr/core/json-check";
import type { NumberStyle } from "@ziffr/core/number-style";
import { installPack, installSolutionFile, readPack, readSolutionFile } from "@/app/pack-actions";
import type { SolutionPreview } from "@ziffr/core/solutions";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { useAfterInstall } from "./after-install";
import { useOpenPackPreview } from "./preview-view";
import { SolutionDialog } from "./solution-dialog";

// Where the prompt for the assistant is: Ziffr itself reads no PowerPoint or PDF.
const FROM_A_REPORT = "https://docs.ziffr.net/packs-and-themes/powerpoint-to-pack/";

/** The header's button for adding a Pack from a file, with the file's problems and the way from a report. */
export function ImportFromFile({ viewer, numberStyle }: { viewer: string; numberStyle: NumberStyle }) {
  const added = useAfterInstall();
  const openPreview = useOpenPackPreview();
  const input = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [pending, start] = useTransition();
  const [solution, setSolution] = useState<{ text: string; preview: SolutionPreview } | null>(null);
  const router = useRouter();
  const read = (f: File | undefined) => {
    // The same file chosen again, once fixed, is read again.
    if (input.current) input.current.value = "";
    if (!f) return;
    if (f.size > PACK_LIMITS.bytes) { setProblems([{ path: "", line: null, message: `The file is ${f.size.toLocaleString("en")} bytes; at most ${PACK_LIMITS.bytes.toLocaleString("en")} are allowed.` }]); return; }
    start(async () => {
      try {
        const text = await f.text();
        const several = unwrap(await readSolutionFile(text));
        if (several) { setProblems([]); setSolution({ text, preview: several }); return; }
        const res = unwrap(await readPack(text));
        setProblems(res.ok ? [] : res.problems);
        if (!res.ok) return;
        openPreview({
          preview: res.preview, viewer, numberStyle,
          install: async (confirmed) => {
            added(unwrap(await installPack(text, confirmed)), res.preview);
          },
        });
      } catch (e) {
        toast.error("The file could not be read", { description: shown(e) });
      }
    });
  };
  return (
    // A quiet, secondary way in: at the right, on a phone on a row of its own.
    <div className="flex max-w-full min-w-0 flex-col items-end text-right max-sm:w-[calc(100vw-2rem)]">
      <input ref={input} type="file" accept="application/json,.json" aria-label="Starter Kit file" className="hidden" onChange={(e) => read(e.target.files?.[0])} />
      <Button variant="ghost" className="h-11 sm:h-9" disabled={pending} onClick={() => input.current?.click()}><Upload aria-hidden /> Import from file</Button>
      <p className="text-xs text-muted-foreground"><a href={FROM_A_REPORT} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center px-2.5 underline sm:min-h-8">From PowerPoint or PDF?<span className="sr-only"> (opens in a new tab)</span></a></p>
      {solution && (
        <SolutionDialog preview={solution.preview} onClose={() => setSolution(null)} onInstall={async (choices) => {
          const made = unwrap(await installSolutionFile(solution.text, choices));
          toast.success(`${made.workspaces.length} Workspaces created`, { description: made.workspaces.map((w) => w.name).join(", ") });
          setSolution(null);
          router.refresh();
        }} />
      )}
      {problems.length > 0 && (
        <div role="alert" className="w-80 max-w-full rounded-[var(--radius-control)] border border-destructive/40 p-3 text-sm [overflow-wrap:anywhere]">
          <p className="font-medium">This file is not a Starter Kit Ziffr can install:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">{problems.map((p, i) => <li key={i}>{p.line ? `Line ${p.line}: ` : ""}{p.path ? <code>{p.path}</code> : null} {p.message}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
