// "Let it come by itself" (GLOSSARY: Spreadsheet Source, Automation Template; spec 0147): choose where the folder or file
// is, paste its link, download a ready n8n workflow, and cancel its key again. The server checks everything; this only
// shows it.
"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { save } from "@/lib/save-file";
import { cancelFetchKey, downloadFetchWorkflow } from "./fetch-actions";

const TAP = "max-sm:min-h-11";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const PLACES = {
  onedrive: { label: "OneDrive", account: "Microsoft", how: "In OneDrive, choose Copy link on the folder or the file.", example: "https://1drv.ms/..." },
  sharepoint: { label: "SharePoint or Teams", account: "Microsoft", how: "In SharePoint or Teams, choose Copy link on the folder or the file.", example: "https://contoso.sharepoint.com/..." },
  "google-drive": { label: "Google Drive", account: "Google", how: "Open the folder, the file or the Google Sheet and copy the address from the top of your browser.", example: "https://drive.google.com/..." },
} as const;
type Place = keyof typeof PLACES;

/** The card on a Spreadsheet Source's page. `workspaceId` is the Workspace the page was drawn for, `hasKey`, `keyEndsOn`
 * and `lastFetchedAt` are the Source's summary, `automationUrl` is this Installation's n8n, when it has one. */
export function FetchCard({ workspaceId, sourceId, hasKey, keyEndsOn, lastFetchedAt, automationUrl }: { workspaceId: string; sourceId: number; hasKey: boolean; keyEndsOn: string | null; lastFetchedAt: string | null; automationUrl?: string | null }) {
  const router = useRouter();
  const [place, setPlace] = useState<Place>("onedrive");
  const [link, setLink] = useState("");
  const [made, setMade] = useState<{ fileName: string; workflow: string; firstBox: string; looks: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const where = PLACES[place];

  const download = () =>
    start(async () => {
      setError(null);
      const r = await downloadFetchWorkflow(workspaceId, sourceId, place, link);
      if ("error" in r) return setError(String(r.error));
      setMade(r);
      save(r.fileName, r.workflow, "application/json");
      router.refresh();
    });
  const cancel = () =>
    start(async () => {
      setError(null);
      const r = await cancelFetchKey(workspaceId, sourceId);
      if ("error" in r) return setError(String(r.error));
      setAsking(false);
      setMade(null);
      router.refresh();
    });

  return (
    <Card className="min-w-0">
      <CardHeader><CardTitle><h2>Let the file come by itself</h2></CardTitle></CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-4 text-sm">
        <p>n8n, a separate tool, can fetch the file from OneDrive, SharePoint or Google Drive. It looks shortly after each period of your numbers ends, and for some days after in case the file is late. Ziffr takes the numbers you confirmed and does not keep the file.</p>
        <label className="flex flex-col gap-1">
          <span className="font-medium">Where is your file?</span>
          <NativeSelect value={place} onChange={(e) => { setPlace(e.target.value as Place); setLink(""); setMade(null); setError(null); }} className={`text-base ${TAP}`}>
            {Object.entries(PLACES).map(([value, p]) => <option key={value} value={value}>{p.label}</option>)}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">Link to the folder or the file</span>
          <span className="text-muted-foreground">{where.how} From a folder, the newest file is taken. With a file, exactly that one.</span>
          <Input value={link} onChange={(e) => { setLink(e.target.value); setMade(null); }} type="url" inputMode="url" placeholder={where.example} className={`text-base ${TAP}`} maxLength={900} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </label>
        <p>The file you download holds a key that hands files to this spreadsheet. Keep it to yourself. Downloading again ends the key of your earlier file, and you can cancel it here at any time.</p>
        <Button type="button" className={`self-start ${TAP}`} disabled={busy || !link.trim()} onClick={download}>{busy ? "One moment..." : "Download my workflow"}</Button>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        {made && (
          <div role="status" className="flex min-w-0 flex-col gap-2">
            <p className="break-words">Saved as {made.fileName} in your Downloads folder.</p>
            <Button type="button" variant="link" className={`h-auto self-start p-0 underline ${TAP}`} onClick={() => save(made.fileName, made.workflow, "application/json")}>Save it again</Button>
            <ol className="flex list-decimal flex-col gap-2 pl-5">
              <li>In n8n, press Create workflow. At the top, next to its name, press ···, then Import JSON, and choose the saved file.</li>
              <li>Double-click the box <strong>{made.firstBox}</strong> and sign in with your {where.account} account. Do the same in the box <strong>Download</strong>. If it asks for a Client ID, that part is for your IT.</li>
              <li>Press Execute workflow to try it.</li>
              <li>Press Publish at the top right (older versions: the Active switch). It then looks {made.looks} at 9 (UTC).</li>
            </ol>
            <p>If you add a number here that comes more often, download the workflow again.</p>
            {automationUrl && <a href={automationUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", className: `self-start ${TAP}` })}>Open n8n</a>}
          </div>
        )}
        <div className="flex flex-col gap-2 border-t pt-4">
          <p>
            {!hasKey
              ? keyEndsOn ? `The key ended on ${day(keyEndsOn)}. Download your workflow again for a new one.` : "No key is in use."
              : `A key is in use${keyEndsOn ? ` until ${day(keyEndsOn)}` : ""}. ${lastFetchedAt ? `The last file came on ${day(lastFetchedAt)}.` : "No file has come yet."}`}
          </p>
          {hasKey && (asking ? (
            <div className="flex flex-col gap-2">
              <p>The workflow you downloaded then stops handing files over.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="destructive" className={TAP} disabled={busy} onClick={cancel}>Yes, cancel the key</Button>
                <Button type="button" variant="outline" className={TAP} disabled={busy} onClick={() => setAsking(false)}>Keep it</Button>
              </div>
            </div>
          ) : (
            <Button type="button" variant="outline" className={`self-start ${TAP}`} onClick={() => setAsking(true)}>Cancel the key</Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
