// The segmented control made of links (spec 0079; design guide, "Reference screens"): a few views of one card, each
// with its own address, so a reload or a shared link shows the same view. A switch that keeps no address is a
// `ToggleGroup`.
import Link from "next/link";
import { cn } from "@/lib/utils";

/** The views as one row of links; the one marked `on` is the view shown. */
export function SegmentLinks({ label, items }: { /** Names the group for screen readers, such as "Comparison mode". */ label: string; items: { /** The view's name, with an icon where it has one; a name hidden on a narrow screen stays for screen readers. */ label: React.ReactNode; href: string; on: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex max-w-full flex-wrap gap-0.5 rounded-[var(--radius-control)] bg-muted p-0.5">
      {items.map((i) => (
        <Link key={i.href} href={i.href} scroll={false} aria-current={i.on ? "true" : undefined}
          className={cn("inline-flex min-h-7 items-center justify-center gap-1.5 [&_svg]:size-4 rounded-[calc(var(--radius-control)-2px)] px-3 text-xs font-medium whitespace-nowrap no-underline outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:min-h-11 max-md:min-w-11 max-md:text-sm pointer-coarse:min-h-11 pointer-coarse:min-w-11", i.on ? "card-edge bg-card text-foreground" : "text-muted-foreground hover:text-foreground")}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
