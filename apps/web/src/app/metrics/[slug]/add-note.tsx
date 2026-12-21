// The quiet way to add a Value Note on the latest period (GLOSSARY: Value Note), as the latest block of a Metric and of
// a Rating draws it. The page passes it only for someone who may write one.
import Link from "next/link";
import { StickyNote } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The "Add note on <period>" link. */
export function AddNote({ href, label }: { href: string; label: string }) {
  return <Link href={href} className={cn(buttonVariants({ variant: "link", size: "sm" }), "-ml-2.5 min-h-11 md:min-h-8")}><StickyNote aria-hidden /> Add note on {label}</Link>;
}
