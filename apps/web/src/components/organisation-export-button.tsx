// The download of an Organisation Export (spec 0111, ticket 5; GLOSSARY: Organisation Export): a form that posts to the
// download.
import { Button } from "@/components/ui/button";

/** The download button. */
export function OrganisationExportButton() {
  // A POST, never a link: a page elsewhere cannot start a download by sending the browser to it.
  return <form method="post" action="/settings/export/organisation/download"><Button type="submit" className="min-h-11">Download the Organisation Export</Button></form>;
}
