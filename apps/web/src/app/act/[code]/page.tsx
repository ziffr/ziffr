// An Action link's page (spec 0085, GLOSSARY: Action link): one person answers one Question or approves or sends back
// one Approval without signing in. The code in the address is the credential and is never shown. The page shows only
// the one item, as the link's person may see it now, with no navigation; every way a link can stop working shows the
// same words. Never cached, never listed, and it tells no other site its address (next.config.ts).
import { headers } from "next/headers";
import { openActionLink } from "@ziffr/core/action-links";
import { networkAddress } from "@ziffr/core/sign-in-limits";
import { ActForm } from "./act-form";

export const dynamic = "force-dynamic";

/** The words when a link does not open, alike for every reason. */
function Gone({ limited = false }: { limited?: boolean }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 p-4 sm:p-6">
      <h1 className="text-xl font-semibold">{limited ? "Too many tries" : "This link no longer works"}</h1>
      <p className="text-sm text-muted-foreground">{limited ? "Wait a minute and open the link again." : "Sign in to see what is waiting."}</p>
      <a href="/login" rel="noreferrer" className="inline-flex h-12 items-center justify-center rounded-lg border px-4 text-base font-medium">Sign in</a>
    </main>
  );
}

/** The page of one link. */
export default async function ActionLinkPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const opened = await openActionLink(code, networkAddress(await headers()));
  if (opened.status !== "ok") return <Gone limited={opened.status === "limited"} />;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-4 sm:p-6">
      <ActForm code={code} token={opened.token} view={opened.view} />
    </main>
  );
}
