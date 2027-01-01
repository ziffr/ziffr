// Download my data (GLOSSARY: Personal Data Download): one sentence and a form that posts to the download. Used on Your
// settings and on its own page.
import { Button } from "@/components/ui/button";

/** The download button. */
export function MyDataDownload() {
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">One file with what Ziffr keeps about you in every Workspace. Keep it private.</p>
      {/* A POST, never a link: a page elsewhere cannot start a download by sending the browser to it. */}
      <form method="post" action="/my-data/download">
        <Button type="submit" variant="outline" className="min-h-11">Download my data</Button>
      </form>
    </div>
  );
}
