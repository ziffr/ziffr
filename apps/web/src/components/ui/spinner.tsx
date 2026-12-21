// A small turning circle for something that is working (GLOSSARY: none; a shared look, no word of its own). Decoration only:
// the words beside it say what is going on, so it is hidden from screen readers. Stands still for people who asked for less motion.
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** The turning circle; size and colour follow the text around it. */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 aria-hidden className={cn("size-4 shrink-0 animate-spin motion-reduce:animate-none", className)} />;
}
