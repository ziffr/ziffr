"use client";
// The Marketplace on the Packs page (specs 0030, 0059 and 0072, GLOSSARY: Marketplace, Pack, New creator): the newest
// free Packs and a search, From Ziffr and Community, each as a card (marketplace-card.tsx) that opens the Pack's page
// (marketplace-pack.tsx) before it is added, and taking a newer version of an installed one. Every request goes from
// Ziffr's server; the browser only names a search, Packs and their versions, and the core checks each file and its
// signature. On a Pack's page, "Use this pack" opens the guided set-up, which installs it at "Set it up"; any other Pack
// is added from its page.
import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { Refused, shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { installFromTheMarketplace, readFromMarketplace, readMarketplaceUpdatePlan, searchPacks, updateFromTheMarketplace } from "@/app/pack-actions";
import type { MarketplaceListing } from "@ziffr/core/marketplace";
import type { UpdatePlan } from "@ziffr/core/pack-updates";
import type { NumberStyle } from "@ziffr/core/number-style";
import { LogoChange } from "./pack-logo";
import { drawingName, MarketplacePackCard, useCardDrawings } from "./marketplace-card";
import { useOpenMarketplacePack } from "./marketplace-pack";
import { useAfterInstall } from "./after-install";
import { marketplaceSetUpPath, setsUp } from "@/app/use-pack/paths";

/** Browsing and searching the Marketplace, and installing a Pack from it. `installed` marks what the Workspace has. */
export function MarketplaceSearch({ installed, viewer, numberStyle }: { installed: { packId: string; version: string }[]; viewer: string; numberStyle: NumberStyle }) {
  const router = useRouter();
  const added = useAfterInstall();
  const [q, setQ] = useState("");
  // What was asked for with what came back; null while the first question is out.
  const [found, setFound] = useState<{ query: string; packs: MarketplaceListing[] } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const openPack = useOpenMarketplacePack();
  const [pending, start] = useTransition();
  // A search that fails says so in the section: nobody pressed anything when the newest Packs are asked for.
  const search = useCallback((query: string) => start(async () => {
    try {
      setFound({ query: query.trim(), packs: unwrap(await searchPacks(query)) });
      setProblem(null);
    } catch (e) {
      setProblem(shown(e));
    }
  }), []);
  // The newest Packs show before a search.
  useEffect(() => { search(""); }, [search]);
  const open = (l: MarketplaceListing) => start(async () => {
    try {
      const res = unwrap(await readFromMarketplace(l.id, l.version));
      if (!res.ok) throw new Refused(`The Marketplace's file is not a Pack Ziffr can install: ${res.problems[0]?.message ?? ""}`);
      openPack({
        preview: res.preview, listing: l, installed: have.has(l.id), viewer, numberStyle,
        install: async ({ assistantTexts }) => {
          // A Pack that sets something up is installed by the guided set-up, at "Set it up", which is where the person
          // confirms what it asks. The whole page is loaded: the flow is drawn without the app around it.
          if (setsUp(res.preview.items.map((i) => i.kind))) return window.location.assign(marketplaceSetUpPath(l.id, l.version));
          added(unwrap(await installFromTheMarketplace(l.id, l.version, { assistantTexts })), res.preview);
        },
      });
    } catch (e) { toast.error("Not done", { description: shown(e) }); }
  });
  const have = new Map(installed.map((p) => [p.packId, p.version]));
  const parts = [
    { id: "from-ziffr", title: "From Ziffr", packs: found?.packs.filter((l) => l.id.startsWith("ziffr/")) ?? [] },
    { id: "community", title: "Community", packs: found?.packs.filter((l) => !l.id.startsWith("ziffr/")) ?? [] },
  ].filter((p) => p.packs.length);
  // In the order they are shown, so the first cards are drawn first.
  const drawings = useCardDrawings(parts.flatMap((p) => p.packs));
  return (
    <section aria-labelledby="marketplace" className="space-y-3">
      <div>
        <h2 id="marketplace" className="text-sm font-medium">From the Marketplace</h2>
        <p className="text-sm text-muted-foreground">Free Packs from Ziffr and from others, newest first. Ziffr checks each file&rsquo;s signature and every item before it shows one. Pictures are drawn with Sample Data.</p>
      </div>
      <form className="flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); search(q); }}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} placeholder="e.g. SaaS, shop, club" aria-label="Search the Marketplace" />
        <Button type="submit" variant="outline" disabled={pending}><Search aria-hidden /> Search</Button>
      </form>
      {problem && <p role="alert" className="text-sm font-medium">{problem}</p>}
      {!problem && !found && <p role="status" className="text-sm text-muted-foreground">Asking the Marketplace for the newest Packs&hellip;</p>}
      {!problem && found && !parts.length && <p role="status" className="text-sm text-muted-foreground">{found.query ? "No free Pack matches." : "The Marketplace lists no free Pack yet."}</p>}
      {!problem && parts.map((part) => (
        <div key={part.id} className="@container space-y-1.5">
          <h3 id={`marketplace-${part.id}`} className="text-xs font-medium">{part.title} <span className="fig text-muted-foreground">{part.packs.length}</span></h3>
          <ul aria-labelledby={`marketplace-${part.id}`} className="grid gap-3 @md:grid-cols-2 @2xl:grid-cols-3">
            {part.packs.map((l) => (
              <MarketplacePackCard key={l.id} listing={l} drawing={drawings[drawingName(l)]} installed={have.has(l.id)} pending={pending} onOpen={() => open(l)} viewer={viewer} numberStyle={numberStyle} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** "Version … on the Marketplace" on an installed Pack, and updating to it after seeing what changes. */
export function MarketplaceUpdate({ installId, name, version }: { installId: number; name: string; version: string }) {
  return <PackUpdate name={name} version={version} button={`Version ${version} on the Marketplace…`} from="From the Marketplace: its signature holds." read={() => readMarketplaceUpdatePlan(installId, version)} apply={(c) => updateFromTheMarketplace(installId, version, c)} />;
}

/** A newer version of an installed Pack, and updating to it after seeing what changes; `read` and `apply` are the server
 * calls of where the version comes from (the Marketplace, or the Packs that come with Ziffr). */
export function PackUpdate({ name, version, button, from, read: readPlan, apply }: {
  name: string; version: string; button: string; from: string;
  read: () => ReturnType<typeof readMarketplaceUpdatePlan>; apply: (c: { assistantTexts: boolean }) => ReturnType<typeof updateFromTheMarketplace>;
}) {
  const router = useRouter();
  const [plan, setPlan] = useState<UpdatePlan | null>(null);
  const [okAssistant, setOkAssistant] = useState(false);
  const [pending, start] = useTransition();
  const run = (f: () => Promise<void>) => start(async () => { try { await f(); } catch (e) { toast.error("Not done", { description: shown(e) }); } });
  const read = () => run(async () => {
    const res = unwrap(await readPlan());
    if (!res.ok) throw new Refused(`The file is not a Pack Ziffr can install: ${res.problems[0]?.message ?? ""}`);
    setOkAssistant(false);
    setPlan(res.plan);
  });
  const ready = !!plan && !plan.blocked && (okAssistant || !plan.assistantTexts.length);
  return (
    <>
      <Button size="sm" disabled={pending} onClick={read}><RefreshCw aria-hidden /> {button}</Button>
      <Dialog open={!!plan} onOpenChange={(o) => { if (!o) setPlan(null); }}>
        {plan && (
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogTitle>Update {name} from {plan.from} to {plan.to}</DialogTitle>
            <DialogDescription>{from} What you changed stays as you made it; the new version is offered beside it.{plan.major ? " A new major version: it may change how things look or work." : ""}</DialogDescription>
            <LogoChange logo={plan.logo} author={plan.author} />
            <ul className="space-y-1 text-sm">
              {plan.items.map((i) => <li key={i.key}>{i.name}: <span className="text-muted-foreground">{i.change}{i.changedHere ? ", changed here" : ""}</span></li>)}
            </ul>
            {plan.assistantTexts.length > 0 && (
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={okAssistant} onChange={(e) => setOkAssistant(e.target.checked)} className="mt-0.5 accent-[var(--color-ink)]" /> I read the words aimed at assistants: {plan.assistantTexts.map((t) => `“${t.text}”`).join(", ")}</label>
            )}
            {plan.blocked && <p role="alert" className="text-sm font-medium">{plan.blocked}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPlan(null)}>Cancel</Button>
              <Button disabled={!ready || pending} onClick={() => run(async () => { unwrap(await apply({ assistantTexts: okAssistant })); toast.success(`${name} updated to ${version}`); setPlan(null); router.refresh(); })}>Update to {version}</Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
