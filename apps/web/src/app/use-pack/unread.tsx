// For a Marketplace Pack that cannot be set up just now (spec 0072; GLOSSARY: Pack, Marketplace): why, in the words the
// core gives for people (the Marketplace is off or cannot be reached, the version was withdrawn, the file was refused),
// and the way back.
import { PACKS_PAGE } from "./paths";

/** "This Pack cannot be opened", with the reason and the way to the Packs page. Nothing was installed. */
export function PackUnread({ why }: { why: string }) {
  return (
    <div className="mx-auto w-full max-w-xl space-y-4 md:py-8">
      <h1 className="text-[length:var(--text-2xl)] leading-tight">This Starter Kit cannot be opened</h1>
      <p className="break-words text-sm text-muted-foreground">{why}</p>
      {/* A plain link, as every way out of the set-up. */}
      <a href={PACKS_PAGE} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Go to the Starter Kits page</a>
    </div>
  );
}
