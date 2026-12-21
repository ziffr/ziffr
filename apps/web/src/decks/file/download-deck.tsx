"use client";
// Download of a deck Ziffr makes (GLOSSARY: Deck; spec 0069): a menu with the three kinds of .pptx. The server sends the
// drawing of what this person may see and notes the download; the file is written here, in the browser.
import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { readDeckForFile } from "@/app/deck-file-actions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { shown, unwrap } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { deckFileName, downloadedWords } from "./file-name";
import { rasterise } from "./rasterise";
import type { DeckFileKind } from "./write-deck-file";

/** The kinds of file a deck is downloaded as. */
export const DOWNLOAD_KINDS: { kind: DeckFileKind; words: string; hint?: string }[] = [
  { kind: "powerpoint", words: "PowerPoint or Keynote" },
  { kind: "google", words: "Google Slides" },
  { kind: "plain", words: "Plain, for your own template", hint: "No logo or Theme, so you can apply your own design." },
];

/** Hands the browser a file to save. */
function save(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  // Not at once: some browsers read the address after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** What downloads a deck: `download` writes one kind of file in the browser, `busy` says it is at it. Used by the Download
 * button and by the Export menu of the deck page. */
export function useDeckDownload(id: number) {
  const [busy, setBusy] = useState(false);
  const download = async (kind: DeckFileKind) => {
    setBusy(true);
    try {
      const { name, drawing, address } = unwrap(await readDeckForFile(id, kind));
      // Loaded when asked for: nobody who only looks at a deck pays for the writer.
      const { writeDeckFile } = await import("./write-deck-file");
      const bytes = await writeDeckFile(drawing, { kind, title: name, address, png: rasterise });
      save(bytes, deckFileName(name, kind));
      toast.success(downloadedWords(kind));
    } catch (err) {
      toast.error("Not downloaded", { description: shown(err) });
    } finally {
      setBusy(false);
    }
  };
  return { busy, download };
}

/** The button that downloads a deck. */
export function DownloadDeck({ id, className }: { id: number; className?: string }) {
  const { busy, download } = useDeckDownload(id);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={busy} className={cn("inline-flex min-h-11 items-center gap-2 text-sm font-medium disabled:opacity-50", className)}>
        <Download aria-hidden className="size-5" />
        {busy ? "Preparing…" : "Download"}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-2rem)]">
        {DOWNLOAD_KINDS.map(({ kind, words, hint }) => (
          <DropdownMenuItem key={kind} onClick={() => download(kind)} className="min-h-11 flex-col items-start justify-center gap-0 text-base md:text-sm">
            {words}
            {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
