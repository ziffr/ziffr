// A Starter Kit's tags as plain words, on its cards and pages (spec 0072; GLOSSARY: Pack Tag).
// Security: tags are untrusted words from a kit's file or the Marketplace's listing. The core cleans them
// (knownPackTags) before they get here, and they are only ever drawn as text.
import { cn } from "@/lib/utils";

/** The tags of one kit; nothing for a kit without any. Not pressable: on a card the whole card is the link. */
export function KitTags({ tags, className }: { tags?: readonly string[]; className?: string }) {
  if (!tags?.length) return null;
  return (
    <ul aria-label="Tags" className={cn("flex flex-wrap gap-1.5", className)}>
      {tags.map((t) => <li key={t} className="max-w-full rounded-full border border-input px-2 py-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">{t}</li>)}
    </ul>
  );
}
