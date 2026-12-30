"use client";
// "Keep my account" on the paused page (GLOSSARY: Deleted person): the app's banner that offers it needs a Workspace.
import { useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { keepPausedAccount } from "./actions";

/** Ends the waiting deletion. */
export function KeepButton() {
  const [pending, start] = useTransition();
  const keep = () => start(async () => {
    try { unwrap(await keepPausedAccount()); toast.success("Your account stays."); } catch (err) { toast.error("Not kept", { description: shown(err) }); }
  });
  return <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={keep}>Keep my account</Button>;
}
