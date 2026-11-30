"use client";
// What a Pack's page says beforehand where slides cannot be shown (GLOSSARY: Pack, Deck, Installation Settings): the
// Pack brings a Deck Template, and the slide editor has no license key at an address where it needs one. Only that one
// sentence is drawn, for whoever sees the page: nothing else about the settings, and no way to them.
import { TriangleAlert } from "lucide-react";
import type { PackPreviewItem } from "@ziffr/core/packs";
import { useSlideLicense } from "@/decks/slide-license";
import { needsLicenseKey } from "@/decks/slide-license-rules";

/** The note under a Pack that brings a deck, where this Ziffr cannot show slides yet; nothing otherwise, and nothing
 * while that is not known. */
export function SlidesNote({ items }: { items: readonly Pick<PackPreviewItem, "kind">[] }) {
  const license = useSlideLicense(items.some((i) => i.kind === "deck"));
  // The answer comes only in a browser, so the address can be read here.
  if (!license || license.failed || license.key || !needsLicenseKey(window.location, process.env.NODE_ENV === "production")) return null;
  return (
    <p className="flex items-start gap-2 rounded-[var(--radius-input)] bg-muted p-2.5">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> Slides cannot be shown on this Ziffr yet. The rest of this Pack works.
    </p>
  );
}
