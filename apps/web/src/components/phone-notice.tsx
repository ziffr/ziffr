"use client";
// The notice a phone sees in place of a Desktop-first page (spec 0055; GLOSSARY: Route Tier): "This page needs a larger
// screen", a Copy link button and a way Home. One component for the server's notice page and the client's backup check,
// so both say the same. It holds no data of anyone: the words depend on the path alone.
import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Home, MonitorSmartphone } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { noticeFor } from "@/lib/phone-block";

/** The notice for the page at `path`; Copy link copies the address the person opened. */
export function PhoneNotice({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  const words = noticeFor(path);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div role="note" className="mx-auto w-full max-w-md rounded-[var(--radius-card)] border border-border bg-card p-6 text-card-foreground shadow-[var(--shadow-card)]">
      <h1 className="flex items-start gap-2 text-[length:var(--text-2xl)] leading-tight"><MonitorSmartphone aria-hidden className="mt-1 size-5 shrink-0" /> {words.title}</h1>
      <p className="mt-3 text-sm">{words.advice}</p>
      {words.name && words.why && <p className="mt-2 break-words text-sm text-muted-foreground">{words.name.charAt(0).toUpperCase() + words.name.slice(1)}: {words.why}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="button" className="h-11 flex-auto" onClick={copy}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Link copied" : "Copy link"}</Button>
        <Link href="/" className={buttonVariants({ variant: "outline", className: "h-11 flex-auto" })}><Home aria-hidden /> Home</Link>
      </div>
      <p role="status" className="sr-only">{copied ? "Link copied" : ""}</p>
    </div>
  );
}
