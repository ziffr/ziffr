"use client";
// Rename and delete for one of the person's own Spreadsheet Sources (spec 0147; GLOSSARY: Spreadsheet Source).
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PHONE_BUTTON_SM } from "@/app/setup/phone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteSourceAction, removePlaceAction, renameSourceAction } from "./actions";

/** The Rename and Delete buttons of a Source. */
export function SourceActions({ id, name, after }: { id: number; name: string; after?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"rename" | "delete" | null>(null);
  const [text, setText] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const done = (result: { error: string } | { ok: true }, then?: string) => {
    if ("error" in result) return setError(result.error);
    setMode(null);
    if (then) router.push(then);
    else router.refresh();
  };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {mode === null && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="button" variant="outline" className={PHONE_BUTTON_SM} aria-label={`Rename ${name}`} onClick={() => setMode("rename")}>Rename</Button>
          <Button type="button" variant="outline" className={PHONE_BUTTON_SM} aria-label={`Delete ${name}`} onClick={() => setMode("delete")}>Delete</Button>
        </div>
      )}
      {mode === "rename" && (
        <form className="flex flex-col gap-2 sm:flex-row sm:items-center" onSubmit={async (e) => { e.preventDefault(); done(await renameSourceAction(id, text)); }}>
          <Input aria-label="Name of this spreadsheet" className="h-11 text-base" value={text} maxLength={120} onChange={(e) => setText(e.target.value)} autoFocus />
          <Button type="submit" className={PHONE_BUTTON_SM}>Save name</Button>
          <Button type="button" variant="outline" className={PHONE_BUTTON_SM} onClick={() => setMode(null)}>Cancel</Button>
        </form>
      )}
      {mode === "delete" && (
        <div className="flex flex-col gap-2">
          <p className="text-sm">Delete “{name}”? We forget where its numbers are. Values you sent stay.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" variant="destructive" className={PHONE_BUTTON_SM} onClick={async () => done(await deleteSourceAction(id), after)}>Yes, delete</Button>
            <Button type="button" variant="outline" className={PHONE_BUTTON_SM} onClick={() => setMode(null)}>Keep it</Button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Forgets one Place of a Source. */
export function RemovePlace({ id, metricId, name }: { id: number; metricId: number; name: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button type="button" variant="outline" className={PHONE_BUTTON_SM} aria-label={`Forget where ${name} is`} onClick={async () => {
        const result = await removePlaceAction(id, metricId);
        if ("error" in result) setError(result.error);
        else router.refresh();
      }}>Forget</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </>
  );
}
