"use client";
// The "From a Pack…" button of an empty Dashboards screen and of the dashboards list (GLOSSARY: Pack, Main dashboard; spec 0080):
// the same offer as the Pack card of the New dashboard window, shown by the same rule (usePackOffered, from the core's
// `mayAddPack`), so only whoever may use a Pack sees it. The Packs page checks again.
import Link from "next/link";
import { Package } from "lucide-react";
import { PACKS_PAGE } from "@/app/use-pack/paths";
import { usePackOffered } from "@/components/from-a-pack";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** A button to the Packs page; nothing for whoever may not add a Pack. */
export function DashboardFromPack({ className }: { className?: string }) {
  if (!usePackOffered()) return null;
  return (
    <Link href={PACKS_PAGE} className={cn(buttonVariants({ variant: "outline" }), className)}>
      <Package aria-hidden /> From a Starter Kit…
    </Link>
  );
}
