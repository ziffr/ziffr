// Showcase Visit (GLOSSARY: Showcase Visit; spec 0098): the thin line on every page of a visit, so nobody mistakes made-up numbers for real ones.
/** "Showcase: <name>, signed in as <person>". Names only; nothing of any Workspace. */
export function ShowcaseBar({ showcase, person }: { showcase: string; person: string }) {
  return (
    <div role="status" className="border-b border-border bg-muted px-4 py-1.5 text-center text-xs text-muted-foreground">
      Showcase: <span className="font-medium text-foreground">{showcase}</span>, signed in as <span className="font-medium text-foreground">{person}</span>
    </div>
  );
}
