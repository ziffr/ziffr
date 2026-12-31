// The one screen before the plan for a person whom sign-in gave no name (spec 0151; GLOSSARY: First Steps): what to
// call them, saved to their profile at once. Shared by the Owner's and the invited person's first screens.
import { useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { saveName } from "./actions";
import { ScreenHeading } from "./parts";

/** Asks for the name; `onNamed` gets it as the server kept it. */
export function NameScreen({ onNamed }: { onNamed: (name: string) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const r = await saveName(name);
      if (isActionError(r)) setError(r.error);
      else return onNamed(r.name);
    } catch (e) {
      unstable_rethrow(e);
      setError(UNEXPECTED);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <ScreenHeading title="Hi, I'm glad you're here. What should I call you?" />
      <label htmlFor="fs-call-me" className="mb-1.5 block text-sm font-medium">Your name</label>
      <Input id="fs-call-me" value={name} maxLength={80} autoComplete="name" className="h-11 text-base md:h-9 md:text-sm" onChange={(e) => setName(e.target.value)} />
      <p role="alert" className="mt-3 text-sm text-destructive empty:mt-0">{error}</p>
      <Button type="submit" className="mt-4 h-11 w-full md:h-10" disabled={busy || !name.trim()}>{busy ? "Saving…" : "Next"}</Button>
    </form>
  );
}
