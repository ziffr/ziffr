// Download my data (GLOSSARY: Personal Data Download): one sentence and a form that posts to the download, or, when the
// person signed in too long ago, a button that signs them in again. Used on Your profile and on its own page.
import { Button } from "@/components/ui/button";
import { signInAgainForMyData } from "@/app/auth-actions";

/** The download button after a sign-in from the last 10 minutes, else the one that asks for a new sign-in. */
export function MyDataDownload({ signedInRecently }: { signedInRecently: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">One file with what Ziffr keeps about you in every Workspace. Keep it private.{!signedInRecently && " It asks for a sign-in from the last 10 minutes."}</p>
      {/* A POST, never a link: a page elsewhere cannot start a download by sending the browser to it. */}
      <form method={signedInRecently ? "post" : undefined} action={signedInRecently ? "/my-data/download" : signInAgainForMyData}>
        <Button type="submit" variant="outline" className="min-h-11">{signedInRecently ? "Download my data" : "Sign in again to download"}</Button>
      </form>
    </div>
  );
}
