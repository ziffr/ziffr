// Where a Showcase Partner's one-time sign-in link lands (GLOSSARY: Showcase Partner; spec 0101 ticket 13, decision 35). Opening the
// page uses nothing up: a mail scanner or a link preview that fetches the address changes no state, and only the button below, a
// post from this page, uses the link. The token is in the address after the # sign, which no server, log or referrer ever sees.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { showcasesAreOn } from "@ziffr/core/showcase-switch";
import { AuthHeading, AuthNotice, AuthShell } from "@/components/auth-shell";
import { EnterForm } from "./enter-form";

export const dynamic = "force-dynamic";
/** Not for a search engine, and its address is told to no other site. "same-origin", not "no-referrer": with that one a browser
 * posts the button's form with `Origin: null`, which the middleware refuses. */
export const metadata: Metadata = { title: "Open the Partner screen", robots: { index: false, follow: false }, referrer: "same-origin" };

/** Asks for one press of the button. */
export default async function PartnerEnter({ searchParams }: { searchParams: Promise<{ failed?: string }> }) {
  if (!(await showcasesAreOn().catch(() => false))) notFound();
  const { failed } = await searchParams;
  return (
    <AuthShell>
      <AuthHeading title="Open the Partner screen">Press the button to sign in to your Showcases. The link works once and only for a few minutes.</AuthHeading>
      {failed ? <AuthNotice>That link does not work any more. Ask for a new one.</AuthNotice> : null}
      <EnterForm />
    </AuthShell>
  );
}
