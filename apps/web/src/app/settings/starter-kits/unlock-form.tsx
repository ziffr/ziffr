"use client";
// The Unlock Number of a priced Starter Kit and the field for its Unlock Code (GLOSSARY: Unlock Number, Unlock Code).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { enterKitCode } from "@/app/kit-unlock-actions";

/** For Owners and Admins: the number to quote to the seller, and the code received in return. */
export function UnlockForm({ kitId, number }: { kitId: string; number: string }) {
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const id = `unlock-code-${kitId}`;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const answer = await enterKitCode(kitId, code);
          if ("error" in answer) return setMessage({ error: true, text: answer.error });
          setCode("");
          setMessage({ error: false, text: answer.endsOn ? `Unlocked until ${answer.endsOn}.` : "Unlocked." });
          router.refresh();
        });
      }}
    >
      <p className="text-sm">Your unlock number: <span className="select-all break-all font-mono font-medium">{number}</span></p>
      <label htmlFor={id} className="block text-sm font-medium">Unlock code</label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input id={id} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} dir="ltr" className="min-h-11 text-base sm:flex-1" />
        <Button type="submit" className="min-h-11" disabled={busy || !code.trim()}>Unlock</Button>
      </div>
      {message && <p role={message.error ? "alert" : "status"} className="text-sm">{message.text}</p>}
    </form>
  );
}
