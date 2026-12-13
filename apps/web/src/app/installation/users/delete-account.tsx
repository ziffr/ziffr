"use client";
// Deleting a User's account (GLOSSARY: User, Installation Admin, Deleted person; spec 0071): asked for with the User's
// address typed, so a slip never deletes the wrong one. It holds only what the page shows; the core decides and refuses.
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deleteUserAccount } from "@/app/installation-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** The button and, once opened, the form that deletes this User's account. */
export function DeleteAccount({ userId, who, email, reason }: { userId: string; who: string; email: string | null; reason?: string | null }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  // A User without an address cannot be confirmed by one, so none is offered.
  // The row menu of the Users table leads here with #delete-account: open the form at once, its field first.
  useEffect(() => { if (!reason && window.location.hash === "#delete-account") setOpen(true); }, [reason]);
  if (!email) return null;
  // Shown but off, with the reason before any click; the core still refuses on its own.
  if (reason) return (<>
    <Button type="button" variant="outline" size="sm" disabled aria-label={`Delete the account of ${who}`}>Delete account</Button>
    <p className="w-full max-w-[62ch] text-xs text-muted-foreground">{reason}</p>
  </>);
  return (
    <>
      <Button type="button" variant="outline" size="sm" aria-expanded={open} aria-label={`Delete the account of ${who}`} onClick={() => setOpen(!open)}>Delete account</Button>
      {open && (
        <form
          id="delete-account"
          className="w-full scroll-mt-20 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await deleteUserAccount(userId, typed);
              if ("error" in r) { toast.error("Not done", { description: r.error }); return; }
              toast.success("The account is deleted.");
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <label className="block text-xs">
            <span className="mb-1 block">Type their email address, {email}, to confirm</span>
            <Input autoFocus type="email" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={254} autoComplete="off" className="max-w-sm" />
          </label>
          <Button type="submit" variant="destructive" size="sm" disabled={pending || !typed.trim()}>{pending ? "Deleting…" : "Delete this account"}</Button>
          <p className="max-w-[62ch] text-xs text-muted-foreground">This cannot be undone. It is refused while they belong to a Workspace: transfer ownership first, or close the Workspace.</p>
        </form>
      )}
    </>
  );
}
