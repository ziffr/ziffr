"use client";
// GLOSSARY: Schedule. On a phone, the quarter's name in the control row opens a bottom sheet listing quarters and a Today button; each is a plain
// link, so the choice is in the address. From md up the page's header row (previous, name, next, Today) does this.
import { useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/** The quarters to offer, each with its address, and the address of today's quarter from today. */
export function JumpSheet({ label, quarters, todayHref }: { label: string; quarters: { id: string; label: string; href: string; current: boolean }[]; todayHref: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="ghost" aria-label={`${label}, jump to another quarter`} className="h-11 px-2 text-base font-semibold" onClick={() => setOpen(true)}>{label}</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="overflow-y-auto pb-[env(safe-area-inset-bottom)] md:hidden">
          <SheetHeader><SheetTitle>Jump to</SheetTitle></SheetHeader>
          <nav aria-label="Quarters" className="space-y-2 px-4 pb-4">
            <Link href={todayHref} onClick={() => setOpen(false)} className={cn(buttonVariants({ variant: "default" }), "h-11 w-full")}>Today</Link>
            <ul className="space-y-1.5">
              {quarters.map((q) => (
                <li key={q.id}>
                  <Link href={q.href} aria-current={q.current ? "true" : undefined} onClick={() => setOpen(false)} className={cn(buttonVariants({ variant: q.current ? "secondary" : "outline" }), "h-11 w-full justify-start", q.current && "font-semibold")}>{q.label}{q.current && ", this quarter"}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </SheetContent>
      </Sheet>
    </>
  );
}
