// Telling a person that Tips come by email (GLOSSARY: Tip; spec 0091), where they give their address or join a trial and
// Tips are on by default there. The same fixed words for everybody; the Privacy notice only where legal pages are linked.
import { legalLinks } from "@ziffr/core/legal-links";

/** The sentence, with a link to the Privacy notice on hosted Ziffr. `short` is the small line of the sign-in page. */
export function TipsNotice({ className = "", short = false }: { className?: string; short?: boolean }) {
  const links = legalLinks();
  return (
    <p className={`${short ? "text-xs" : "text-sm"} text-muted-foreground ${className}`}>
      {short ? "We also send short tips by email; you can stop them at any time." : "While you try Ziffr, and on a paid plan afterwards, we send you short tips by email about what it can do. You can stop them at any time."}
      {links && <> <a href={links.privacy} target="_blank" rel="noopener" className="underline underline-offset-4 hover:text-foreground max-md:inline-flex max-md:min-h-11 max-md:items-center">Privacy notice</a></>}
    </p>
  );
}
