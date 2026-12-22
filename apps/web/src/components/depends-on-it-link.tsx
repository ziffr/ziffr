// The way from a refusal to delete, archive or hide a Metric to its Where used tab (GLOSSARY: Where used, spec 0120). A plain
// link: the tab shows only what the person may see.
import Link from "next/link";
import { cn } from "@/lib/utils";

/** The address of a Metric's Where used tab. */
export const whereUsedHref = (slug: string) => `/metrics/${encodeURIComponent(slug)}?tab=where-used`;

/** "See what depends on it", 44 px tall on a phone. */
export function DependsOnItLink({ slug, onFollow, className }: { slug: string; /** Closes the dialog the link sits in. */ onFollow?: () => void; className?: string }) {
  return (
    <Link href={whereUsedHref(slug)} onClick={onFollow} className={cn("flex min-h-11 w-fit items-center font-medium text-foreground underline underline-offset-2 sm:min-h-0 sm:py-1", className)}>
      See what depends on it
    </Link>
  );
}
