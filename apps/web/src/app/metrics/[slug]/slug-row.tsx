"use client";
// The "Name in Feeds and the API" row of a Metric's Details (GLOSSARY: Metric, Feed): the Metric's slug, read only, with a
// copy button, so a person setting up a Feed or an automation can see the name the flow uses. The slug is already in the
// page's address and in what the person may open, so it shows no more than they already have.
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Row } from "./settings-rows";

/** The row, or nothing for a Metric without a slug. */
export function SlugRow({ slug }: { slug: string | null | undefined }) {
  if (!slug) return null;
  return (
    <Row k="Name in Feeds and the API" help="Read only. A Feed or a program uses this name for the Metric.">
      <span className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 break-all rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{slug}</code>
        <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-0" aria-label={`Copy the name ${slug}`}
          onClick={() => { void navigator.clipboard?.writeText(slug).then(() => toast.success("Copied"), () => toast.error("Not copied", { description: "Select the name and copy it by hand." })); }}>
          <Copy aria-hidden /> Copy
        </Button>
      </span>
    </Row>
  );
}
