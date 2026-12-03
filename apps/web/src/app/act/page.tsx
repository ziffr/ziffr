// An Action link's page (spec 0085, GLOSSARY: Action link): one person answers one Question or approves or sends back
// one Approval without signing in. The code is the credential and sits after the `#` of the address, which a browser
// never sends: this page is the same for everyone and holds no code. Never cached, never listed (next.config.ts).
import type { Metadata } from "next";
import { ActLink } from "./act-form";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** The page of an Action link: the client part reads the fragment and asks for the item. */
export default function ActionLinkPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-4 sm:p-6">
      <ActLink />
    </main>
  );
}
