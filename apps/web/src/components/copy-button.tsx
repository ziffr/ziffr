"use client";
// A Copy button (GLOSSARY: Feed Key): puts a text on the clipboard in the browser only, and says so with a toast. The text
// is never sent anywhere. Where the clipboard is not allowed (an older phone browser, a page without https) it falls back to
// selecting a hidden field and copying from it; if that fails too, it asks the person to copy by hand.
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Copies `text`; true when it worked. Browser only. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback: a field the browser can select. 16 px so iOS does not zoom.
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.appendChild(field);
    field.select();
    field.setSelectionRange(0, text.length);
    try { return document.execCommand("copy"); } catch { return false; } finally { field.remove(); }
  }
}

/** The shared Copy button: "Copied" on success. `label` names what is copied for screen readers. */
export function CopyButton({ text, label = "Copy", what, className, variant = "outline" }: { text: string; label?: string; what?: string; className?: string; variant?: "outline" | "ghost" | "default" }) {
  return (
    <Button type="button" size="sm" variant={variant} className={className} aria-label={what ? `Copy ${what}` : undefined}
      onClick={async () => { if (await copyText(text)) toast.success("Copied"); else toast.error("Not copied", { description: "Select it and copy by hand." }); }}>
      <Copy aria-hidden /> {label}
    </Button>
  );
}
