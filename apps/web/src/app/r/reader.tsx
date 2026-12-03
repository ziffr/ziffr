"use client";
// The client parts of the Recipient reader (spec 0081): asking for a link, confirming a number, signing out.
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { askForLink, confirmNumber, leaveReader } from "./recipient-actions";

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
