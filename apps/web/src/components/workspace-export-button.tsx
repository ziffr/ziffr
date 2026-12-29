// The download of a Workspace Export (spec 0040, ticket 8; GLOSSARY: Workspace Export): a form that posts to the
// download. Shared by the Export page and the screen of an ended trial, which has no other page.
import { Button } from "@/components/ui/button";

/** The download button. */
export function WorkspaceExportButton({ variant = "default" }: { variant?: "default" | "outline" }) {
  // A POST, never a link: a page elsewhere cannot start a download by sending the browser to it.
  return <form method="post" action="/settings/export/download"><Button type="submit" variant={variant}>Download the Workspace Export</Button></form>;
}
