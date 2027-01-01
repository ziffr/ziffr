"use client";
// **Use in a spreadsheet** for the Metrics ticked in the Metrics list (spec 0092; GLOSSARY: Spreadsheet Link): a name,
// then the address, shown this once, and how to put it into Google Sheets or Excel. It says who may read the address and
// promises no live numbers. The core decides what may be picked.
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { makeSpreadsheetLink } from "@/app/spreadsheet-link-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { isActionError, UNEXPECTED } from "@/lib/action-error";

const BUTTON = "min-h-11 sm:min-h-9";
const copy = (text: string, done: string) => {
  const failed = () => toast.error("Copying did not work: select the text instead.");
  // Without a secure address a browser has no clipboard.
  if (!navigator.clipboard) failed();
  else navigator.clipboard.writeText(text).then(() => toast.success(done), failed);
};
const YOURS = <Link href="/settings/profile#spreadsheet-links" className="underline underline-offset-4">Your settings</Link>;

/** What a person should know before the address leaves Ziffr with their spreadsheet. */
function Warnings() {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
      <li>Anyone who can open your spreadsheet may be able to read this address, and the numbers.</li>
      <li>The values pass through Google or Microsoft when their spreadsheet reads them.</li>
      <li>Your spreadsheet fetches the numbers now and then, not the moment they change.</li>
    </ul>
  );
}

/** The address, once, with the two ways to use it. */
// The file writes decimals with a point: "en_US" makes a German sheet read them so. Semicolons, because a sheet with a
// decimal comma takes nothing else between arguments, and an English one takes them too.
function Made({ address, onDone }: { address: string; onDone: () => void }) {
  const formula = `=IMPORTDATA("${address}"; ","; "en_US")`;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="text-sm font-medium">Copy the address now; it is not shown again.</p>
      <div className="flex flex-wrap gap-2">
        <Input readOnly value={address} onFocus={(e) => e.target.select()} aria-label="Spreadsheet address" className="min-h-11 min-w-0 flex-1 basis-48 font-mono sm:min-h-9" />
        <Button type="button" className={BUTTON} onClick={() => copy(address, "Address copied")}>Copy</Button>
      </div>
      <div className="space-y-2 text-sm">
        <h3 className="font-medium">Google Sheets</h3>
        <p>Click an empty cell, paste this formula and press Enter. Keep the whole line: its end makes decimals arrive as numbers in every language of Sheets.</p>
        <code className="block rounded-[var(--radius-control)] border border-border p-2 text-xs [overflow-wrap:anywhere]">{formula}</code>
        <Button type="button" variant="outline" className={BUTTON} onClick={() => copy(formula, "Formula copied")}>Copy formula</Button>
      </div>
      <div className="space-y-1 text-sm">
        <h3 className="font-medium">Excel</h3>
        <p>Choose Data, then Get Data, then From Web. Paste the address, press OK, then Load. If Excel asks how to sign in, choose Anonymous. Refresh All fetches the numbers again.</p>
      </div>
      <Warnings />
      <p className="text-sm text-muted-foreground">You can revoke it at any time on {YOURS}.</p>
      <div className="flex justify-end"><Button type="button" variant="outline" className={BUTTON} onClick={onDone}>Done</Button></div>
    </div>
  );
}

function Form({ ids, address, onMade, onDone }: { ids: number[]; address: string; onMade: (address: string) => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();
  if (address) return <Made address={address} onDone={onDone} />;
  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          try {
            const r = await makeSpreadsheetLink(name, ids);
            if (isActionError(r)) setProblem(r.error);
            else onMade(r);
          } catch {
            setProblem(UNEXPECTED);
          }
        });
      }}
    >
      <Field>
        <FieldLabel htmlFor="spreadsheet-link-name">Name</FieldLabel>
        <Input id="spreadsheet-link-name" required maxLength={80} placeholder="Board sheet" value={name} onChange={(e) => setName(e.target.value)} className="min-h-11 text-base sm:min-h-9 sm:text-sm" />
      </Field>
      <Warnings />
      {problem && <p role="alert" className="text-sm text-destructive">{problem} See {YOURS}.</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" className={BUTTON} onClick={onDone}>Cancel</Button>
        <Button type="submit" className={BUTTON} disabled={pending || !name.trim()}>{pending ? "Making…" : "Make the address"}</Button>
      </div>
    </form>
  );
}

/** The dialog for the ticked Metrics; `ids` are those taken when it opened. */
export function SpreadsheetLinkDialog({ ids, onClose }: { ids: number[] | null; onClose: () => void }) {
  // Kept with the pick it was made for: an answer that arrives after Cancel never shows under another pick.
  const [made, setMade] = useState<{ ids: number[]; address: string } | null>(null);
  const address = made && made.ids === ids ? made.address : "";
  const close = () => { setMade(null); onClose(); };
  const count = ids?.length ?? 0;
  return (
    // Once the address is on screen a stray press outside does not take it away: it cannot be shown again.
    <Dialog open={ids !== null} disablePointerDismissal={Boolean(address)} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent size="lg">
        <DialogTitle>Use in a spreadsheet</DialogTitle>
        <DialogDescription>A private address that gives your spreadsheet the values of {count} {count === 1 ? "Metric" : "Metrics"}, as far as you may see them. It can only read.</DialogDescription>
        {ids && <Form ids={ids} address={address} onMade={(address) => setMade({ ids, address })} onDone={close} />}
      </DialogContent>
    </Dialog>
  );
}
