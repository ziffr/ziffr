"use client";
// What a Pack's page says beforehand where slides cannot be shown (GLOSSARY: Pack, Deck, Installation Settings): every
// Deck Template the Pack brings is drawn in the slide editor, which has no license key at an address where it needs one.
// A Pack with a deck that Ziffr makes says nothing, since that deck shows without a key. Only that one
// sentence is drawn, for whoever sees the page: nothing else about the settings, and no way to them.
import { TriangleAlert } from "lucide-react";
import type { PackPreviewItem } from "@ziffr/core/packs";
import { useSlideLicense } from "@/decks/slide-license";
import { needsLicenseKey } from "@/decks/slide-license-rules";

/** What the note reads of a Pack's entries. */
type SlidesNoteItem = { kind: PackPreviewItem["kind"]; made?: boolean };

/** The note under a Pack whose decks are all drawn, where this Ziffr cannot show slides yet; nothing otherwise, and nothing
 * while that is not known. */
export function SlidesNote({ items }: { items: readonly SlidesNoteItem[] }) {
  const decks = items.filter((i) => i.kind === "deck");
  const allDrawn = decks.length > 0 && !decks.some((i) => i.made);
  const license = useSlideLicense(allDrawn);
  // The answer comes only in a browser, so the address can be read here.
  if (!allDrawn || !license || license.failed || license.key || !needsLicenseKey(window.location, process.env.NODE_ENV === "production")) return null;
  return (
    <p className="flex items-start gap-2 rounded-[var(--radius-control)] bg-muted p-2.5">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> Slides cannot be shown on this Ziffr yet. The rest of this Pack works.
    </p>
  );
}
