// "Google Sheet" and "Excel workbook" in a list of ready-made ways to send to a Feed (spec 0145; GLOSSARY: Feed):
// "Set up" opens the matching connect page for that Feed. The page checks the id and who asks.
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

const SHEETS = [
  { label: "Google Sheet", href: "/connect-google-sheet" },
  { label: "Excel workbook", href: "/connect-excel" },
] as const;

/** The two list items; put them inside the list they head. */
export function SheetSetUpRows({ feedId }: { feedId: string }) {
  return SHEETS.map((s) => (
    <li key={s.href} className="flex items-center gap-3 py-2">
      <span className="min-w-0 flex-1 font-medium">{s.label}</span>
      <Link href={`${s.href}?feed=${encodeURIComponent(feedId)}`} className={buttonVariants({ variant: "outline", size: "sm" }) + " max-md:h-11"} aria-label={`Set up ${s.label}`}>Set up</Link>
    </li>
  ));
}
