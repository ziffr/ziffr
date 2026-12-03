"use client";
// The client parts of the Recipient reader (spec 0081): asking for a link, confirming a number, signing out.
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { askForLink, confirmNumber, leaveReader } from "./recipient-actions";

/** The form that asks for a sign-in link; the answer is the same for every address. */
export function AskForLink() {
  const [address, setAddress] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = () => start(async () => {
    const r = await askForLink(address);
    setSaid(r.status === "sent" ? "If this address was invited, a link is on its way. Open it in this browser within 30 minutes." : r.status === "invalid" ? "Enter one email address." : r.status === "limited" ? "Too many tries. Wait a minute and try again." : "Reload the page and try again.");
  });
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <label className="flex flex-col gap-1 text-sm font-medium">Your email address
        <Input type="email" required autoComplete="email" value={address} onChange={(e) => setAddress(e.target.value)} className="h-12 text-base" />
      </label>
      <Button type="submit" disabled={pending} className="h-12 text-base">Send me a link</Button>
      {said && <p className="text-sm text-muted-foreground" role="status">{said}</p>}
    </form>
  );
}

/** The button that confirms one current number; pressing again changes nothing. */
export function ConfirmButton({ releaseId }: { releaseId: string }) {
  const [said, setSaid] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-1">
      <Button type="button" variant="outline" disabled={pending || (said !== null && said.startsWith("Thank"))} className="h-12 text-base"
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
