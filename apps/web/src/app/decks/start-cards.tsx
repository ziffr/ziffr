"use client";
// The Decks start screen (GLOSSARY: Deck, Dashboard, Fill Spot, Starter Kit): the two ways to a first deck. The server
// says which the person may take; nothing here decides it.
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { makeDeckFromDashboardForm } from "@/app/made-deck-actions";
import { PACKS_PAGE } from "@/app/use-pack/paths";
import { AnsweredForm } from "@/components/answered-form";
import { usePackOffered } from "@/components/from-a-pack";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { PPTX_ACCEPT, uploadOwnPowerpoint } from "./own-powerpoint/upload";

/** "Make a deck from it" for the first dashboard, and a way to pick another one. Only names and ids of dashboards the
 * person sees come here. */
export function DashboardDeck({ dashboards, numbers }: { dashboards: { id: number; name: string }[]; numbers: number }) {
  const [picking, setPicking] = useState(false);
  const first = dashboards[0];
  return (
    <AnsweredForm action={makeDeckFromDashboardForm} className="flex flex-col gap-3">
      {picking ? (
        <NativeSelect name="dashboard" aria-label="Dashboard" className="w-full max-md:[&_select]:h-11">
          {dashboards.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </NativeSelect>
      ) : (
        <>
          <input type="hidden" name="dashboard" value={first.id} />
          <p className="[overflow-wrap:anywhere]"><strong className="font-semibold">{first.name}</strong> · {numbers} {numbers === 1 ? "number" : "numbers"}</p>
        </>
      )}
      <Button type="submit" className="min-h-12 w-full">Make a deck from it</Button>
      {!picking && dashboards.length > 1 && (
        <Button type="button" variant="ghost" onClick={() => setPicking(true)} className="min-h-11 self-center text-sm font-normal underline underline-offset-[3px]">Pick another dashboard</Button>
      )}
    </AnsweredForm>
  );
}

/** Where an own PowerPoint is dropped or chosen; after the upload the person goes on to say which number is which. */
export function PowerpointDrop() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function upload(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setProblem("");
    const answer = await uploadOwnPowerpoint(file);
    if ("error" in answer) {
      setProblem(answer.error);
      setBusy(false);
    } else router.push(`/decks/own-powerpoint/${answer.id}`);
  }
  return (
    <>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files[0]); }}
        className={cn("flex flex-col items-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed p-5 text-center", over ? "border-foreground bg-muted" : "border-[var(--input)]")}
      >
        <p className="text-sm text-muted-foreground">{busy ? "Uploading…" : "Drop your PowerPoint here"}</p>
        <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()} className="min-h-12 px-4">Choose a file</Button>
        <input ref={input} type="file" hidden accept={PPTX_ACCEPT} aria-label="PowerPoint file (.pptx, up to 10 MB)" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void upload(f); }} />
      </div>
      <p role="alert" className="mt-2 text-sm text-destructive empty:hidden">{problem}</p>
    </>
  );
}

/** The small Starter Kit line, for those who may add one. */
export function StarterKitLine() {
  if (!usePackOffered()) return null;
  return (
    <p className="mt-4 text-sm text-muted-foreground">
      Want ready-made templates? <Link href={PACKS_PAGE} className="inline-flex min-h-11 items-center underline underline-offset-[3px]">Start from a Starter Kit</Link>
    </p>
  );
}
