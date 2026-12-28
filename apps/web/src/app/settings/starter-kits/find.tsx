"use client";
// Find a Starter Kit while the Marketplace connection is on (specs 0030, 0059, 0072 and 0140, GLOSSARY: Marketplace,
// Starter Kit, Pack Audience, Workspace Profile): search while typing and one tag, the filter column over the answer,
// and every kit as a card (marketplace-card.tsx) that opens the kit's page (marketplace-pack.tsx) before it is added.
// The first list comes with the page from Ziffr's server, so nothing is asked just because the page was shown. Every
// request goes from that server; the browser only names what the person typed or pressed, and kits and their versions.
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { toast } from "sonner";
import type { FoundPacks, MarketplaceListing } from "@ziffr/core/marketplace";
import type { NumberStyle } from "@ziffr/core/number-style";
import { becauseText } from "@ziffr/core/pack-ranking";
import { aboutListing, filterKits, inTab, sortKits, withOfferedSystems, type BrowseKit, type KitFilter } from "@ziffr/core/kit-browse";
import { installFromTheMarketplace, installSolutionFromTheMarketplace, readFromMarketplace, searchPacks } from "@/app/pack-actions";
import { PHONE_TEXT_LINK } from "@/app/setup/phone";
import { fromPath, marketplaceSetUpPath, setsUp } from "@/app/use-pack/paths";
import { useSlideOver } from "@/components/slide-over-host";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Refused, shown, unwrap } from "@/lib/action-error";
import { useAfterInstall } from "./after-install";
import { FavouriteHeart, KitLayout, type Browsing } from "./browse";
import { cardTiles, drawingName, MarketplacePackCard, useCardDrawings } from "./marketplace-card";
import { useOpenMarketplacePack } from "./marketplace-pack";
import { PartnerContact } from "./partner-offer";
import { SolutionDialog } from "./solution-dialog";
import type { SolutionPreview } from "@ziffr/core/solutions";
import { useSeen } from "./use-seen";

/** The pause after the last letter typed before the Marketplace is asked. */
export const TYPING_PAUSE_MS = 350;

/** The search words and the one tag. */
type Choice = { q: string; tag: string };
/** The filters the Marketplace's search takes, which it is asked where one value is ticked, so that it finds beyond its first 50. */
const ASKED = [["functions", "function"], ["industries", "industry"], ["employeeBands", "size"], ["segments", "customer"]] as const;
const serverFilters = (filter: KitFilter) => Object.fromEntries(ASKED.flatMap(([group, key]) => (filter[group]?.length === 1 && filter[group][0] !== "unclassified" ? [[key, filter[group][0]!]] : [])));

/** What came back for one question: the Marketplace's answer, or why Ziffr could not ask. */
type Answer = { asked: string; found: FoundPacks } | { asked: string; problem: string };

/** The cards where nothing is suggested, of those listed and not installed. */
const START_WITH = ["ziffr/sales-forecast", "ziffr/board-meeting", "ziffr/finance"];
/** Packs about Ziffr itself, which few look for: they end the list. */
const LAST = ["ziffr/workspace-usage", "ziffr/ziffr-operations"];

function NotReachable({ pending, onCheck }: { pending: boolean; onCheck: () => void }) {
  return (
    <div role="status" className="stock flex flex-col items-center gap-3 rounded-[var(--radius-card)] px-4 py-10 text-center">
      <p className="max-w-[46ch] text-sm"><strong className="block text-base font-medium">The Marketplace is not reachable at the moment.</strong> Please check back later.</p>
      <Button type="button" variant="outline" className="h-11 w-full sm:h-9 sm:w-auto" disabled={pending} onClick={onCheck}>Check again</Button>
    </div>
  );
}

type Props = {
  /** The Marketplace's newest list as the page loaded it. */
  first: FoundPacks;
  /** The pack ids of the Workspace's Starter Kits. */
  installed: string[];
  viewer: string; numberStyle: NumberStyle;
  tab: "all" | "favourites";
  favourites: ReadonlySet<string>;
  /** Null where the viewer may have no Favourites. */
  onFavourite: ((id: string) => void) | null;
  browsing: Browsing;
  /** Kits of this tab that no listing shows (installed Favourites), given the ids listed. */
  unlisted?: (listed: ReadonlySet<string>) => React.ReactNode;
};

/** The cards of the Marketplace's Starter Kits, for one tab. */
export function FindPacks({ first, installed, viewer, numberStyle, tab, favourites, onFavourite, browsing, unlisted }: Props) {
  const router = useRouter();
  const added = useAfterInstall();
  const panel = useSlideOver();
  const openPack = useOpenMarketplacePack();
  // A Starter Kit of several Workspaces is chosen for in its own dialog.
  const [solution, setSolution] = useState<{ listing: MarketplaceListing; preview: SolutionPreview; partner?: string } | null>(null);
  const [share, setShare] = useState(false);
  const [opening, startOpening] = useTransition();
  const [checking, startChecking] = useTransition();
  const [choice, setChoice] = useState<Choice>({ q: "", tag: "" });
  const [answer, setAnswer] = useState<Answer | null>(null);
  // The number of the last question: an answer to an earlier one is dropped.
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const filters = serverFilters(browsing.filter);
  const full = first.reachable && first.full;
  // Asked while something is searched or a tag is chosen, and for a filter only while the newest list is not every kit.
  const searching = !!choice.q.trim() || !!choice.tag;
  const asking = searching || (full && Object.keys(filters).length > 0);
  const question = JSON.stringify([choice.q.trim(), choice.tag, filters]);
  const [again, setAgain] = useState(0);
  const typed = useRef(choice.q);
  useEffect(() => {
    clearTimeout(timer.current);
    const n = ++last.current;
    if (!asking) return;
    // A letter typed waits for the next one; anything pressed asks at once.
    const pause = typed.current === choice.q ? 0 : TYPING_PAUSE_MS;
    typed.current = choice.q;
    timer.current = setTimeout(async () => {
      let got: Answer;
      try {
        got = { asked: question, found: unwrap(await searchPacks(choice.q, { ...filters, ...(choice.tag ? { tag: choice.tag } : {}) })) };
      } catch (e) {
        got = { asked: question, problem: shown(e) };
      }
      if (n === last.current) setAnswer(got);
    }, pause);
    // `question` stands for the words, the tag and the filters.
  }, [question, asking, again]); // eslint-disable-line react-hooks/exhaustive-deps

  const newest = first.reachable ? first.packs : [];
  const waiting = asking && answer?.asked !== question;
  const failed = asking && !waiting && answer && ("problem" in answer ? answer : !answer.found.reachable ? answer : null);
  // While the next answer is on its way, the last one stays.
  const found = asking && answer && "found" in answer && answer.found.reachable ? answer.found : null;
  const listed = asking ? found?.packs ?? newest : newest;
  const suggested = first.reachable ? first.suggested.flatMap((s) => {
    const pack = newest.find((l) => l.id === s.id);
    return pack ? [{ pack, because: becauseText(s.because) }] : [];
  }).slice(0, 3) : [];
  const because = new Map(suggested.map((s) => [s.pack.id, s.because]));
  const lead = suggested.length ? suggested.map((s) => s.pack.id) : START_WITH.filter((id) => !installed.includes(id));
  const rank = (id: string) => (lead.includes(id) ? lead.indexOf(id) : lead.length + (LAST.includes(id) ? 1 : 0));
  // The list's own order is "Suggested": the suggested or good first ones, then the rest, Ziffr's own figures last.
  const plainKits: (BrowseKit & { listing: MarketplaceListing })[] = [...listed]
    .sort((a, b) => (searching ? 0 : rank(a.id) - rank(b.id)))
    .map((l) => ({ ...aboutListing(l), id: l.id, name: l.name, installed: installed.includes(l.id), listing: l }));
  // “Works with” offers what the newest list and this answer bear out together, so a search does not lose a system.
  const kits = withOfferedSystems(plainKits, [...newest, ...listed]);
  const tabbed = inTab(kits, tab, favourites);
  const visible = sortKits(filterKits(tabbed, browsing.filter), browsing.sort);
  // Only the cards that have been in view have a picture, so only their files are asked for.
  const { seen, watch } = useSeen();
  const drawings = useCardDrawings(visible.filter((k) => seen.has(drawingName(k.listing))).map((k) => k.listing));
  const tiles = cardTiles(visible.map((k) => drawings[drawingName(k.listing)]));

  if (!first.reachable) return <><NotReachable pending={checking} onCheck={() => startChecking(() => router.refresh())} />{unlisted?.(new Set())}</>;

  // From the server, for Ziffr's own Packs only; a search brings those of what it found.
  const lines: Record<string, string> = { ...first.lines, ...found?.lines };

  const open = (l: MarketplaceListing) => startOpening(async () => {
    try {
      const res = unwrap(await readFromMarketplace(l.id, l.version));
      if (!res.ok) throw new Refused(`The Marketplace's file is not a Starter Kit Ziffr can install: ${res.problems[0]?.message ?? ""}`);
      if (res.solution) { setShare(false); setSolution({ listing: l, preview: res.solution, partner: res.partner }); return; }
      const { preview } = res;
      openPack({
        partner: res.partner, terms: res.terms, preview, listing: l, installed: installed.includes(l.id), viewer, numberStyle,
        // One tag at a time, and nothing else with it, so that every Pack with the tag shows.
        onTag: (tag) => { panel.close(); browsing.setFilter({}); typed.current = ""; setChoice({ q: "", tag }); },
        install: async ({ assistantTexts, shareContact, terms }) => {
          // A Pack that sets something up is installed by the guided set-up, at "Set it up", which is where the person
          // confirms what it asks. The whole page is loaded, with nothing of this one left open. The preview has been
          // seen here, so the flow opens at its first question and "Use this pack" is pressed only once.
          if (setsUp(preview.items.map((i) => i.kind))) return window.location.assign(fromPath(marketplaceSetUpPath(l.id, l.version), "preview"));
          added(unwrap(await installFromTheMarketplace(l.id, l.version, { assistantTexts, shareContact, terms })), preview);
        },
      });
    } catch (e) { toast.error("Not done", { description: shown(e) }); }
  });
  const clear = () => { typed.current = ""; setChoice({ q: "", tag: "" }); browsing.setFilter({}); };
  const profile = <Link href="/settings/workspace" className={PHONE_TEXT_LINK}>Workspace Profile</Link>;

  const above = (
    <div className="space-y-2">
      <form role="search" className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setAgain((n) => n + 1); }}>
        <div className="relative min-w-0 flex-1 basis-40 sm:max-w-md">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" aria-label="Search Starter Kits" placeholder="Search Starter Kits" value={choice.q} maxLength={100} onChange={(e) => setChoice({ ...choice, q: e.target.value })} className="h-11 pl-9 md:h-9 pointer-coarse:h-11 pointer-coarse:text-base" />
        </div>
        {searching && <Button type="button" variant="ghost" className="h-11 min-w-11 sm:h-9" onClick={clear}><X aria-hidden /> <span className="max-sm:sr-only">Clear</span></Button>}
      </form>
      {choice.tag && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Tag</span>
          <Button type="button" variant="secondary" className="h-auto min-h-11 max-w-full rounded-full px-4 whitespace-normal [overflow-wrap:anywhere]" onClick={() => setChoice({ ...choice, tag: "" })}>{choice.tag} <X aria-hidden /><span className="sr-only">: remove this filter</span></Button>
        </p>
      )}
      {!searching && browsing.sort === "suggested" && tab === "all" && newest.length > 0 && <p className="text-sm text-muted-foreground">Suggestions come from your {profile}.</p>}
    </div>
  );

  return (
    <div>
      <KitLayout kits={tabbed} browsing={browsing} above={above} shown={visible.length}>
        {waiting && <p role="status" className="text-sm text-muted-foreground">Asking the Marketplace&hellip;</p>}
        {failed && "problem" in failed && <p role="alert" className="text-sm font-medium">{failed.problem}</p>}
        {failed && "found" in failed ? <NotReachable pending={false} onCheck={() => { setAnswer(null); setAgain((n) => n + 1); }} /> : !waiting && !failed && !visible.length && (
          <div className="stock flex flex-col items-center gap-3 rounded-[var(--radius-card)] px-4 py-12 text-center">
            {!newest.length && !searching ? <p role="status" className="text-sm">The Marketplace lists no free Starter Kit yet.</p>
              : tab === "favourites" && !searching && !tabbed.length ? <p className="text-sm">No Favourite here yet. Press the heart on a Starter Kit to keep it.</p>
                : <><p className="text-base font-medium">No Starter Kit matches</p><p className="max-w-[46ch] text-sm text-muted-foreground">Try another word, or take a filter away.</p><Button type="button" className="h-11 w-full sm:h-9 sm:w-auto" onClick={clear}>Clear</Button></>}
          </div>
        )}
        {visible.length > 0 && !(failed && "found" in failed) && (
          <div className="@container" ref={watch}>
            <ul aria-label="Starter Kits" className="grid gap-4 @md:grid-cols-2 @3xl:grid-cols-3">
              {visible.map((k, i) => (
                <MarketplacePackCard key={k.id} listing={k.listing} kit={k} line={lines[k.id]} because={tab === "all" && !searching ? because.get(k.id) : undefined}
                  drawing={drawings[drawingName(k.listing)]} tile={tiles[i]} installed={k.installed} pending={opening} onOpen={() => open(k.listing)} viewer={viewer} numberStyle={numberStyle}
                  heart={onFavourite && <FavouriteHeart name={k.name} on={favourites.has(k.id)} onToggle={() => onFavourite(k.id)} />} />
              ))}
            </ul>
          </div>
        )}
        {(found?.full ?? full) && !waiting && <p className="text-sm text-muted-foreground">Showing the first 50 Starter Kits the Marketplace found. Narrow the search or choose a filter to see others.</p>}
        {unlisted?.(new Set(listed.map((l) => l.id)))}
      </KitLayout>
      {solution && (
        <SolutionDialog preview={solution.preview} onClose={() => setSolution(null)}
          waiting={Boolean(solution.partner && solution.preview.terms) && !share}
          above={solution.partner ? <PartnerContact partner={solution.partner} required={Boolean(solution.preview.terms)} checked={share} onChange={setShare} /> : undefined}
          onInstall={async (choices) => {
            const made = unwrap(await installSolutionFromTheMarketplace(solution.listing.id, solution.listing.version, { ...choices, shareContact: share ? solution.partner : undefined }));
            toast.success(`${made.workspaces.length} Workspaces created`, { description: made.workspaces.map((w) => w.name).join(", ") });
            setSolution(null);
            router.refresh();
          }} />
      )}
    </div>
  );
}
