// The legal footer (GLOSSARY: Installation, Ziffr Cloud): imprint, privacy notice, terms and the source, on hosted Ziffr only.
// Where the core says there are no links (every other Installation) it draws nothing. The links are Ziffr's own
// public pages and the same for everybody, so no data of anyone reaches the browser.
import { legalLinks } from "@ziffr/core/legal-links";
import { cn } from "@/lib/utils";

// On a phone the link is 44 px high (padding), without a taller footer: the footer gives up its own padding.
const LINK = "inline-flex min-h-11 items-center md:min-h-0 underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring";

/** Imprint, Privacy notice, Terms and Source code as plain links in a new tab; nothing on an Installation that is not hosted by Ziffr. */
export function LegalFooter({ className = "" }: { className?: string }) {
  const links = legalLinks();
  if (!links) return null;
  return (
    <footer className={cn("px-4 py-0 text-center text-xs text-muted-foreground sm:px-6 md:py-4", className)}>
      <nav aria-label="Legal" className="flex flex-wrap justify-center gap-x-4 gap-y-0 md:gap-y-1">
        <a href={links.imprint} target="_blank" rel="noopener" className={LINK}>Imprint</a>
        <a href={links.privacy} target="_blank" rel="noopener" className={LINK}>Privacy notice</a>
        <a href={links.terms} target="_blank" rel="noopener" className={LINK}>Terms</a>
        <a href="https://github.com/ziffr/ziffr" target="_blank" rel="noopener" className={LINK}>Source code</a>
      </nav>
    </footer>
  );
}

/** "By signing up you agree to the Terms and the Privacy notice." for the sign-in button where an account can be created; null when not hosted. */
export function SignUpAgreement() {
  const links = legalLinks();
  if (!links) return null;
  return (
    <p className="mt-3 text-center text-xs text-muted-foreground">
      By signing up you agree to the <a href={links.terms} target="_blank" rel="noopener" className={LINK}>Terms</a> and the <a href={links.privacy} target="_blank" rel="noopener" className={LINK}>Privacy notice</a>.
    </p>
  );
}
