"use client";
// Where the values of a Metric come from when nobody types them (GLOSSARY: Spreadsheet Source, Feed): the line under the
// header of its page, and the button that takes the next file.
import { useEffect, useState } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { fileNameKey } from "@/app/sources/spreadsheet/spreadsheet-screen";

/** The button to the drop area for the next file of one Metric. */
export function UploadNewFile({ href, wide }: { href: string; wide?: boolean }) {
  return <Link href={href} className={buttonVariants({ className: wide ? "w-full max-md:h-11" : "max-md:h-11" })}>Upload a new file</Link>;
}

/** "December 2026 · from your file Budget.xlsx, uploaded 2 Jan". The file's name never leaves this browser, so another
 * browser says "your spreadsheet" instead. */
export function FileLine({ period, sourceId, uploaded, next }: { period: string | null; sourceId: number | null; uploaded: string | null; next: string | null }) {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    try { setName(sourceId === null ? null : localStorage.getItem(fileNameKey(sourceId))); } catch { /* no storage: the plain words stand */ }
  }, [sourceId]);
  const from = `from your ${name ? `file ${name}` : "spreadsheet"}${uploaded ? `, uploaded ${uploaded}` : ""}`;
  return (
    <div className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
      <p>{period ? `${period} · ${from}` : `Values come ${from}`}</p>
      {next && <p>{next}</p>}
    </div>
  );
}
