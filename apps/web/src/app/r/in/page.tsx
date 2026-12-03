// The page of a Recipient's sign-in link (spec 0081, GLOSSARY: Recipient): the code sits after the `#`, which a browser never
// sends, so this page is the same for everyone and holds no code. Never cached, never listed.
import type { Metadata } from "next";
import { UseLink } from "./use-link";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The page of a sign-in link: the client part reads the fragment and signs in. */
export default function RecipientLinkPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-4 sm:p-6">
      <UseLink />
    </main>
  );
}
