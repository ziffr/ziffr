"use client";
// The client parts of the Recipient reader (spec 0081): asking for a link, confirming a number, signing out.
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { askForLink, confirmNumber, leaveReader, makeSpreadsheetLink, stopSpreadsheetLink } from "./recipient-actions";

/** The form that asks for a sign-in link; the answer is the same for every address. After it, "link sent" takes the form's place. */
export function AskForLink() {
  const [address, setAddress] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = () => start(async () => {
    if (pending) return;
    const r = await askForLink(address);
    if (r.status === "sent") { setProblem(null); setSentTo(address.trim()); return; }
    setProblem(r.status === "invalid" ? "Enter one email address." : r.status === "limited" ? "Too many tries. Wait a minute and try again." : "Reload the page and try again.");
  });
  if (sentTo) {
    return (
      <div className="flex flex-col gap-3" role="status">
        <p className="text-base font-medium">Link sent to <span className="break-all">{sentTo}</span>.</p>
        <p className="text-sm text-muted-foreground">Open it in this browser within 30 minutes. Check your spam folder. If this address was not invited, no link comes.</p>
        <Button type="button" variant="outline" onClick={() => { setSentTo(null); setAddress(""); }} className="h-12 text-base">Use another address</Button>
      </div>
    );
  }
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <label className="flex flex-col gap-1 text-sm font-medium">Your email address
        <Input type="email" required autoComplete="email" value={address} onChange={(e) => setAddress(e.target.value)} className="h-12 text-base" />
      </label>
      <Button type="submit" disabled={pending} className="h-12 text-base">{pending ? "Sending" : "Send me a link"}</Button>
      {problem && <p className="text-sm text-muted-foreground" role="status">{problem}</p>}
    </form>
  );
}

/** The button that confirms one current number; pressing again changes nothing. */
export function ConfirmButton({ releaseId }: { releaseId: string }) {
  const [said, setSaid] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-1">
      <Button type="button" variant="outline" disabled={pending || (said !== null && said.startsWith("Thank"))} className="h-auto min-h-12 whitespace-normal px-4 py-2 text-base"
        onClick={() => start(async () => setSaid((await confirmNumber(releaseId)).message))}>I have taken note of this number</Button>
      {said && <p className="text-sm text-muted-foreground" role="status">{said}</p>}
    </div>
  );
}

/** Signs out of this browser. */
export function LeaveButton() {
  const [pending, start] = useTransition();
  return <Button type="button" variant="outline" disabled={pending} onClick={() => start(() => leaveReader())} className="h-12 text-base">Sign out</Button>;
}

/** One live link of the Recipient, as it is told: no address (only a hash is kept), how it was made, and which program read it last. */
export type LinkLine = { id: string; mode: "fixed" | "latest"; madeOn: string; lastRead: string | null; reader: string | null };

/** "Use in a spreadsheet": makes an address for one list (shown once, with how to use it in Google Sheets and Excel) and lists the ones made, each with a button that stops it. */
export function SpreadsheetLinks({ listId, links, ended, canMake }: { listId: string; links: LinkLine[]; ended: boolean; canMake: boolean }) {
  const [mode, setMode] = useState<"fixed" | "latest">("fixed");
  const [address, setAddress] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const make = () => start(async () => {
    const r = await makeSpreadsheetLink(listId, mode);
    if (r.status === "done") { setAddress(r.address); setSaid(null); } else setSaid(r.message);
  });
  return (
    <details className="rounded-lg border p-3">
      <summary className="min-h-11 cursor-pointer py-2 text-base font-medium">Use in a spreadsheet</summary>
      <div className="flex flex-col gap-3 pt-2">
        {canMake ? <>
        <RadioGroup value={mode} onValueChange={(v) => setMode(v === "latest" ? "latest" : "fixed")} aria-label="What the spreadsheet shows">
          <label className="flex min-h-11 items-start gap-2 text-sm"><RadioGroupItem value="fixed" className="mt-1" /><span>These numbers as they are now. They stay as they are; each row says when a newer one is available.</span></label>
          <label className="flex min-h-11 items-start gap-2 text-sm"><RadioGroupItem value="latest" className="mt-1" /><span>Always the latest. Each refresh shows the newest number{ended ? "" : ", and says when it is no longer kept up to date"}.</span></label>
        </RadioGroup>
        <Button type="button" variant="outline" disabled={pending} onClick={make} className="h-12 text-base">Make an address</Button>
        {said && <p className="text-sm text-muted-foreground" role="status">{said}</p>}
        </> : <p className="text-sm text-muted-foreground">Your access ended, so no new address can be made. The ones below still show what you could see until then.</p>}
        {address && (
          <div className="flex flex-col gap-2" role="status">
            <p className="text-sm font-medium">Copy this address now. It is not shown again. Anyone who has it can read these numbers, so keep it to yourself.</p>
            <Input readOnly value={address} onFocus={(e) => e.currentTarget.select()} aria-label="Address for the spreadsheet" className="h-12 text-base" />
            <Button type="button" variant="outline" onClick={() => void navigator.clipboard?.writeText(address)} className="h-12 text-base">Copy the address</Button>
            <p className="text-sm text-muted-foreground"><strong>Google Sheets:</strong> in a cell, type =IMPORTDATA(&quot;the address&quot;; &quot;,&quot;; &quot;en_US&quot;). Keep the end: it makes decimals arrive as numbers in every language of Sheets. Sheets refreshes it by itself from time to time. <strong>Excel:</strong> Data, Get Data, From Web, paste the address, then Refresh All whenever you want new numbers. The periods are full dates, such as 2026-11-01, the first day of the period.</p>
          </div>
        )}
        {links.length > 0 && (
          <ul className="flex flex-col gap-2">
            {links.map((l) => (
              <li key={l.id} className="flex flex-col gap-2 rounded-md border p-2 text-sm">
                <span>{l.mode === "fixed" ? "These numbers as they were" : "Always the latest"}, made <span className="whitespace-nowrap">{l.madeOn}</span>. {l.lastRead ? <>Last read <span className="whitespace-nowrap">{l.lastRead}</span>{l.reader === "sheets" ? " by Google Sheets" : l.reader === "excel" ? " by Excel" : ""}.</> : "Not read yet."}</span>
                <StopLink id={l.id} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

function StopLink({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return <Button type="button" variant="outline" disabled={pending} onClick={() => start(async () => { await stopSpreadsheetLink(id); })} className="h-12 text-base">Stop this address</Button>;
}
