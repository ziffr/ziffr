"use client";
// The list of a person's own PowerPoint files with upload and delete (spec 0118, ticket 7). The upload goes to
// /api/own-powerpoint as the raw body; the server decides everything again.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { shown, unwrap } from "@/lib/action-error";
import { removeFile } from "./actions";
import { PPTX_ACCEPT, uploadOwnPowerpoint } from "./upload";

type File_ = { id: string; name: string; bytes: number; day: string };

const size = (bytes: number) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

export function Files({ files, included }: { files: File_[]; included: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();

  async function upload(file: globalThis.File) {
    setBusy(true);
    setProblem("");
    const answer = await uploadOwnPowerpoint(file);
    if ("error" in answer) setProblem(answer.error);
    else router.push(`/decks/own-powerpoint/${answer.id}`);
    setBusy(false);
  }

  const remove = async (f: File_) => {
    if (!(await confirm({ title: `Delete ${f.name}?`, description: "The file and the choices you made for it are deleted.", confirmLabel: "Delete" }))) return;
    start(async () => {
      setProblem("");
      try {
        unwrap(await removeFile(f.id));
      } catch (e) {
        setProblem(shown(e));
      }
    });
  };

  return (
    <div className="max-w-3xl">
      {included ? (
        <Field className="stock mb-6 rounded-[var(--radius-card)] p-4">
          <FieldLabel htmlFor="own-powerpoint">Upload a PowerPoint (.pptx, up to 10 MB)</FieldLabel>
          <Input id="own-powerpoint" type="file" accept={PPTX_ACCEPT} disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
          {busy && <p role="status" className="text-sm text-muted-foreground">Uploading…</p>}
        </Field>
      ) : (
        <p className="stock mb-6 rounded-[var(--radius-card)] p-4 text-sm">Filling your own PowerPoint is not available here any more. You can still delete your files.</p>
      )}
      <p role="alert" className="mb-3 text-sm text-destructive empty:hidden">{problem}</p>
      {files.length === 0 ? <p className="text-muted-foreground">No files yet.</p> : (
        <ul className="stock divide-y rounded-[var(--radius-card)]">
          {files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                {included
                  ? <Link href={`/decks/own-powerpoint/${f.id}`} className="font-medium underline [overflow-wrap:anywhere]">{f.name}</Link>
                  : <span className="font-medium [overflow-wrap:anywhere]">{f.name}</span>}
                <p className="text-sm text-muted-foreground">{size(f.bytes)}, {f.day}</p>
              </div>
              <Button variant="outline" disabled={pending} onClick={() => void remove(f)}>Delete</Button>
            </li>
          ))}
        </ul>
      )}
      {dialog}
    </div>
  );
}
