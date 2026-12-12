// The download of an Organisation Export (spec 0111, ticket 5; GLOSSARY: Organisation Export): a form that posts to the
// download, or, when the person signed in too long ago, a button that signs them in again.
import { Button } from "@/components/ui/button";
import { signInAgainForExport } from "@/app/auth-actions";

/** The download button when the person signed in within the last 10 minutes, else the one that asks for a new sign-in. */
export function OrganisationExportButton({ signedInRecently }: { signedInRecently: boolean }) {
  // A POST, never a link: a page elsewhere cannot start a download by sending the browser to it.
  if (signedInRecently) return <form method="post" action="/settings/export/organisation/download"><Button type="submit" className="min-h-11">Download the Organisation Export</Button></form>;
  return <form action={signInAgainForExport}><Button type="submit" className="min-h-11">Sign in again to download</Button></form>;
}
