"use client";
// Download of a deck Ziffr makes (GLOSSARY: Deck; spec 0069): a menu with the two kinds of .pptx. The server sends the
// drawing of what this person may see and notes the download; the file is written here, in the browser.
import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { readDeckForFile } from "@/app/deck-file-actions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { shown, unwrap } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { rasterise } from "./rasterise";
import type { DeckFileKind } from "./write-deck-file";

const KINDS: { kind: DeckFileKind; words: string }[] = [
  { kind: "powerpoint", words: "PowerPoint or Keynote" },
  { kind: "google", words: "Google Slides" },
];

/** Hands the browser a file to save. */
function save(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  // Not at once: some browsers read the address after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The button that downloads a deck. */
export function DownloadDeck({ id, className }: { id: number; className?: string }) {
  const [busy, setBusy] = useState(false);
  const download = async (kind: DeckFileKind) => {
    setBusy(true);
    try {
      const { name, drawing, address } = unwrap(await readDeckForFile(id, kind));
      // Loaded when asked for: nobody who only looks at a deck pays for the writer.
      const { writeDeckFile } = await import("./write-deck-file");
      const bytes = await writeDeckFile(drawing, { kind, title: name, address, png: rasterise });
      const plain = name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ").trim().slice(0, 100) || "Deck";
      save(bytes, `${plain}${kind === "google" ? " (Google Slides)" : ""}.pptx`);
      toast.success("PowerPoint file downloaded");
    } catch (err) {
      toast.error("Not downloaded", { description: shown(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={busy} className={cn("inline-flex min-h-11 items-center gap-2 text-sm font-medium disabled:opacity-50", className)}>
        <Download aria-hidden className="size-5" />
        {busy ? "Preparing…" : "Download"}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        {KINDS.map(({ kind, words }) => (
          <DropdownMenuItem key={kind} onClick={() => download(kind)} className="min-h-11 text-base md:text-sm">
            {words}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
