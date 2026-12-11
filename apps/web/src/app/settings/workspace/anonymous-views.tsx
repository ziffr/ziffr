"use client";
// The fund's anonymous standing views (GLOSSARY: Peer standing, Offer; spec 0097 Part B, ticket 7): an Owner publishes to one company the
// question where it stands among peers, and withdraws it. The page sends this only to an Owner; the core checks again. Peers are named only here.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { publishView, withdrawView } from "@/app/anonymous-view-actions";

type Candidate = { id: number; name: string; company: string };
type View = { id: string; company: string; peers: number; minPeers: number; on: string | null; publishedAt: string };

/** "Anonymous views": the list with Withdraw, and the form that publishes one. */
export function AnonymousViewsForm({ candidates, views }: { candidates: Candidate[]; views: View[] }) {
  const [own, setOwn] = useState("");
  const [peers, setPeers] = useState<number[]>([]);
  const [min, setMin] = useState("5");
  const [pending, start] = useTransition();
  const router = useRouter();
  const toggle = (id: number, on: boolean) => setPeers((p) => (on ? [...p, id] : p.filter((x) => x !== id)));
  const publish = () => start(async () => {
    try {
      unwrap(await publishView({ companyMetricId: Number(own), peers: [...new Set([...peers, Number(own)])], minPeers: Number(min) }));
      toast.success("Published");
      setOwn(""); setPeers([]); router.refresh();
    } catch (err) { toast.error("Not published", { description: shown(err) }); }
  });
  const withdraw = (id: string) => start(async () => {
    try { unwrap(await withdrawView(id)); toast.success("Withdrawn"); router.refresh(); } catch (err) { toast.error("Not withdrawn", { description: shown(err) }); }
  });
  return (
    <SettingsSection title="Anonymous views" description="Show one company of your Organisation where it stands among peers, without naming any of them. At least 5 companies are needed, each from a company of its own that let this Workspace count its Metric. The company sees a rounded place, never a number or a name. You can withdraw a view at any time.">
      {views.length > 0 && (
        <ul className="mb-4 space-y-2 text-sm">
          {views.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 last:border-b-0">
              <span className="min-w-0 break-words"><span className="font-medium">{v.company}</span><span className="block text-muted-foreground">{v.peers} peers, shown with at least {v.minPeers} companies, published {v.publishedAt.slice(0, 10)}</span></span>
              <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => withdraw(v.id)}>Withdraw</Button>
            </li>
          ))}
        </ul>
      )}
      {candidates.length === 0 ? <p className="text-sm text-muted-foreground">No company has let you count a Metric yet. A company switches on &quot;May count in the fund&apos;s anonymous view&quot; on the Offer of the Metric.</p> : (
        <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); publish(); }}>
          <label className="block">The company&apos;s own Metric
            <NativeSelect className="mt-1 block w-full text-base" value={own} onChange={(e) => setOwn(e.target.value)}>
              <option value="">Pick a Metric</option>
              {candidates.map((c) => <option key={c.id} value={c.id}>{c.company}: {c.name}</option>)}
            </NativeSelect>
          </label>
          <fieldset><legend>Peers to compare it with (one Metric per company)</legend>
            {candidates.filter((c) => String(c.id) !== own).map((c) => (
              <label key={c.id} className="flex min-h-11 items-center gap-2"><NativeCheckbox className="size-5" checked={peers.includes(c.id)} disabled={pending} onChange={(e) => toggle(c.id, e.target.checked)} />{c.company}: {c.name}</label>
            ))}
          </fieldset>
          <label className="block">Show only with at least this many companies
            <Input className="mt-1 block min-h-11 w-24 text-base" type="number" min={5} max={50} value={min} onChange={(e) => setMin(e.target.value)} />
          </label>
          <Button type="submit" className="min-h-11" disabled={pending || own === ""}>Publish</Button>
        </form>
      )}
    </SettingsSection>
  );
}
