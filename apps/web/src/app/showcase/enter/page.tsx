// Where a Showcase Visit's one-time sign-in link lands (GLOSSARY: Showcase Visit; spec 0098, #2408). Opening the page uses nothing up
// and sets no cookie: a mail scanner or a link preview that fetches the address changes nothing, and another site's link signs nobody
// in. Only the button below, a post from this page that the middleware checks the Origin of, uses the link.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { looksLikeShowcaseSecret } from "@ziffr/core/showcase-visit";
import { showcasesAreOn } from "@ziffr/core/showcase-switch";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
/** Not for a search engine, and its address (which carries the link) is told to no other site. "same-origin", not "no-referrer":
 * with that one a browser posts the form with `Origin: null`. */
export const metadata: Metadata = { title: "Open the Showcase", robots: { index: false, follow: false }, referrer: "same-origin" };

/** Asks for one press of the button. */
export default async function ShowcaseEnter({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  if (!(await showcasesAreOn().catch(() => false))) notFound();
  const { t } = await searchParams;
  const token = looksLikeShowcaseSecret(t) ? t : null;
  return (
    <AuthShell>
      <AuthHeading title="Open the Showcase">Press the button to look around as a made-up person. The link works once and only for a short time.</AuthHeading>
      <form method="post" action="/showcase/enter/go" className="space-y-3">
        <input type="hidden" name="t" value={token ?? ""} />
        <Button type="submit" disabled={!token} className="min-h-11 w-full">Open the Showcase</Button>
        {!token && <p className="text-sm text-muted-foreground" role="status">This address has no link in it. Open the link you were given, or ask for a new one.</p>}
      </form>
    </AuthShell>
  );
}
