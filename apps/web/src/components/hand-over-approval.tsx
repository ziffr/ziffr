"use client";
// Hand over approval (spec 0094; GLOSSARY: Approval) on a waiting value. Pages show it only to those the core says may
// move the Approval; the people to choose from are fetched when the button is pressed, so none of them is in the page.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserRoundPen } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { approvalTakers, handOverApproval } from "@/app/approval-hand-over-actions";
import { cn } from "@/lib/utils";

/** The button, and after it the choice of who approves instead. */
export function HandOverApproval({ actionId, className }: { actionId: number; className?: string }) {
  const router = useRouter();
  const [people, setPeople] = useState<{ id: string; name: string }[] | null>(null);
  const [to, setTo] = useState("");
  const [pending, start] = useTransition();
  const run = (f: () => Promise<void>) => start(async () => {
    try { await f(); } catch (err) { toast.error("Not done", { description: shown(err) }); }
  });
  const close = () => { setPeople(null); setTo(""); };

  if (people === null) return (
    <div className={className}>
      <Button variant="outline" size="sm" className="max-sm:h-11 max-sm:w-full" disabled={pending} onClick={() => run(async () => setPeople(unwrap(await approvalTakers(actionId))))}>
        <UserRoundPen aria-hidden /> Hand over approval
      </Button>
    </div>
  );

  return (
    <form aria-label="Hand over approval" className={cn("space-y-2 rounded-[var(--radius-control)] border border-[var(--border)] p-3 text-sm", className)} onSubmit={(e) => {
      e.preventDefault();
      const name = people.find((p) => p.id === to)?.name;
      run(async () => {
        unwrap(await handOverApproval(actionId, to));
        toast.success(`Handed over to ${name}`);
        close();
        router.refresh();
      });
    }}>
      {people.length === 0 ? (
        <p>Nobody else can take this approval now. It needs a member who sees the Metric and has no other part in this value.</p>
      ) : (
        <label className="block">
          <span className="mb-1 block font-medium">Who approves instead?</span>
          <NativeSelect value={to} onChange={(e) => setTo(e.target.value)} className="w-full" autoFocus required>
            <NativeSelectOption value="">Choose a person</NativeSelectOption>
            {people.map((p) => <NativeSelectOption key={p.id} value={p.id}>{p.name}</NativeSelectOption>)}
          </NativeSelect>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        {people.length > 0 && <Button type="submit" size="sm" className="max-sm:h-11 max-sm:flex-1" disabled={pending || !to}>Hand over</Button>}
        <Button type="button" variant="ghost" size="sm" className="max-sm:h-11" disabled={pending} onClick={close}>Cancel</Button>
      </div>
    </form>
  );
}
