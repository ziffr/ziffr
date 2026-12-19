"use client";
// The Organisation's Model Key buttons (GLOSSARY: Model Key, Organisation Admin; spec 0119): set or replace the key, test it, remove it with a confirm.
// The key is typed into a password field, never prefilled, and after saving only its last four characters show. The core decides.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shown, unwrap } from "@/lib/action-error";
import { removeOrganisationAskKey, saveOrganisationAskKey, testOrganisationAskKey } from "./actions";

/** Set or replace, test and remove the Organisation's key. */
export function OrganisationKeyButtons({ providerName, set }: { providerName: string; set: boolean }) {
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(!set);
  const [removing, setRemoving] = useState(false);
  const [key, setKey] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const run = (work: () => Promise<unknown>, done: string, after?: () => void) => start(async () => {
    setProblem(null);
    try { unwrap(await work()); toast.success(done); after?.(); } catch (err) { setProblem(shown(err)); }
    setRemoving(false);
  });
  return (
    <>
      {editing ? (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); run(() => saveOrganisationAskKey({ provider: "anthropic", key }), set ? "Key replaced" : "Key saved", () => { setKey(""); setEditing(false); }); }}>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {providerName} key
            <Input type="password" name="organisation-model-key" autoComplete="off" autoCapitalize="none" spellCheck={false} value={key} disabled={pending} onChange={(e) => setKey(e.target.value)} className="min-h-11 border-muted-foreground/50 text-base dark:border-muted-foreground/60" />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="min-h-11" disabled={pending || key.trim().length === 0}>{set ? "Replace key" : "Save key"}</Button>
            {set && <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => { setKey(""); setEditing(false); }}>Cancel</Button>}
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => run(() => testOrganisationAskKey(), "Works")}>Test key</Button>
          <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => setEditing(true)}>Replace key</Button>
          {!removing && <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => setRemoving(true)}>Remove key</Button>}
        </div>
      )}
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      {removing && (
        <div role="alertdialog" aria-label="Remove the key" className="flex flex-col gap-2 rounded-md border p-3 text-sm">
          <p>Remove the Organisation&apos;s key? Workspaces that have copied it keep their own copy.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" className="min-h-11" disabled={pending} onClick={() => run(() => removeOrganisationAskKey(), "Key removed", () => setEditing(true))}>Yes, remove it</Button>
            <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => setRemoving(false)}>Keep it</Button>
          </div>
        </div>
      )}
    </>
  );
}
