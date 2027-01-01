"use client";
// One Heads-up of the panel: its words, Look, and behind "…" the two ways to say it is not wanted (GLOSSARY: Heads-up): Not useful
// (that Heads-up is not shown again) and Mute a
// Metric (none about it is shown). Each is the person's own; the core checks everything.
import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ellipsis } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { markHeadsUpNotUseful, muteHeadsUpMetric } from "@/app/heads-up-actions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** The "…" of a Heads-up: Not useful and one Mute for each of its Metrics. `named` are Metrics the person sees. */
function HeadsUpMenu({ headsUpKey, named, onDone }: { headsUpKey: string; named: { id: number; name: string }[]; onDone: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (work: () => Promise<unknown>, done: string) => start(async () => {
    try { unwrap(await work()); toast.success(done); onDone(); router.refresh(); }
    catch (e) { toast.error("Not saved", { description: shown(e) }); }
  });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={pending} render={<Button variant="ghost" size="icon" className="ml-auto max-sm:size-11" />} aria-label={`More for ${named.map((m) => m.name).join(" and ")}`}>
        <Ellipsis aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto max-w-[80vw]">
        <DropdownMenuItem className="max-sm:min-h-11" onClick={() => run(() => markHeadsUpNotUseful(headsUpKey), "Marked Not useful. It will not come back.")}>Not useful</DropdownMenuItem>
        {named.map((m) => (
          <DropdownMenuItem key={m.id} className="max-sm:min-h-11" onClick={() => run(() => muteHeadsUpMetric(m.id), `Muted ${m.name}`)}>Mute {m.name}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One Heads-up of the list in the panel; `look` opens it on Analyze. The panel keeps what it was given when it opened, so a Heads-up that was said not wanted is hidden here at once. */
export function HeadsUpItem({ headsUpKey, named, readOnly, children, look }: { headsUpKey: string; named: { id: number; name: string }[]; readOnly: boolean; children: ReactNode; look?: ReactNode }) {
  const [gone, setGone] = useState(false);
  return (
    <li hidden={gone} className="space-y-2 p-4 text-sm">
      {children}
      <div className="flex items-center gap-2">
        {look}
        {!readOnly && <HeadsUpMenu headsUpKey={headsUpKey} named={named} onDone={() => setGone(true)} />}
      </div>
    </li>
  );
}
