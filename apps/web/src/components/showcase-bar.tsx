// Showcase Visit (GLOSSARY: Showcase Visit; spec 0098, spec 0101 decision 36): the line on every page of a visit, so nobody mistakes made-up numbers for real ones.
/** "Demo with made-up numbers. Nothing you do here is saved beyond tonight. Prepared by <Partner>." and one "Talk to us" link; never a sign-up. Names and one address only. */
export function ShowcaseBar({ showcase, person, partner, talkTo }: { showcase: string; person: string; partner: string | null; talkTo: string }) {
  return (
    <div role="status" className="border-b border-border bg-muted px-4 py-1.5 text-center text-xs text-muted-foreground">
      Demo with made-up numbers. Nothing you do here is saved beyond tonight.{partner ? <> Prepared by <span className="font-medium text-foreground">{partner}</span>.</> : null}{" "}
      <span className="whitespace-nowrap">{showcase}, signed in as <span className="font-medium text-foreground">{person}</span>.</span>{" "}
      <a href={talkTo} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-2 md:min-h-0">Talk to us</a>
    </div>
  );
}
