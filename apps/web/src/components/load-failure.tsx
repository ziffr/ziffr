"use client";
// What a Slide-over (GLOSSARY: Slide-over) shows when its read did not come back: the words and "Try again", or, when the
// page is from before an update of Ziffr and calls a server action that is gone, "Reload": trying again cannot help there.
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { Button } from "@/components/ui/button";

/** The failure of a panel's read, with the way out that fits the error that was caught. */
export function LoadFailure({ error, words, onRetry }: { error: unknown; words: string; onRetry: () => void }) {
  const stale = unstable_isUnrecognizedActionError(error);
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p className="text-sm">{stale ? "Ziffr was updated. Reload the page." : words}</p>
      <Button type="button" variant="outline" className="h-11 md:h-8 pointer-coarse:h-11" onClick={stale ? () => window.location.reload() : onRetry}>{stale ? "Reload" : "Try again"}</Button>
    </div>
  );
}
