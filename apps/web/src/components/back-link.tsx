// A small "← Schedule" link at the top of a page the Schedule opened (GLOSSARY: Schedule): the Schedule's rows add
// `?back=<the Schedule's own address>#row-<id>` so the person returns to the same quarter, filters and row. The address
// is untrusted input: only a path inside the Schedule is followed, never another place (no open redirect).
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** The address to return to, or null: only a same-app path that starts with /schedule (then nothing, "?", "#" or "/"), no scheme, no second slash, no backslash or control character. Pure. */
export function safeBack(back: string | string[] | undefined): string | null {
  const v = Array.isArray(back) ? back[0] : back;
  if (typeof v !== "string" || v.length > 500 || !/^\/schedule(?:[?#/]|$)/.test(v)) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(v) || v.startsWith("//") || v.slice(1).includes("//")) return null;
  return v;
}

/** The link back to the Schedule, or nothing when `back` is not a Schedule address. */
export function BackLink({ back, className, fallback }: { back: string | string[] | undefined; className?: string; fallback?: { href: string; label: string } }) {
  const safe = safeBack(back);
  const href = safe ?? fallback?.href;
  if (!href) return null;
  return (
    <Link href={href} className={`mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground max-sm:min-h-11 ${className ?? ""}`}>
      <ArrowLeft aria-hidden className="size-4" /> {safe ? "Schedule" : fallback?.label}
    </Link>
  );
}

/** A path with the way back added: `back` is the Schedule's address and `id` the row to return to. Pure. */
export function withBack(path: string, back: string, id: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}back=${encodeURIComponent(`${back}#row-${id}`)}`;
}
